// Template -> designer project conversion (and SVG rebind).
//
// Renders a bundled Folio library template with the engine, then converts the
// rendered element tree into an editable designer project: one page per doc
// page, one designer element per drawn shape/text. Pure and deterministic
// (no DOM, no localStorage) so it runs in Node for verification as well as
// in the browser.
//
// Fidelity notes (also in the README): non-horizontal lines are dropped
// (counted); pattern fills are rebuilt as designer pattern paints when the
// tile is simple shapes, otherwise dropped; paths and custom polygons are
// kept as shapes that scale/move with their bbox (path `d` is stored
// relative to the bbox origin); tables arrive as separate shapes/texts;
// text is rebound to {{...}} where it matches the template data, otherwise
// static.
import { Folio, registry } from './engine.js';
import { FILTERS, parseXML } from '@andojoks/folio-studio-js';
import { newElement, solid } from './model.js';
import { clone, uid } from './util.js';

const r2 = (n) => Math.round(n * 100) / 100;
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

// ---- data flattening + rebind ------------------------------------------------------
/** Flatten a data object to leaf paths, e.g. { signatories: [{name}] } ->
 *  { 'signatories[0].name': ... }. Same path syntax as model.js getPath. */
export function flattenData(data, prefix = '', out = {}) {
  if (data && typeof data === 'object') {
    if (Array.isArray(data)) data.forEach((v, i) => flattenData(v, `${prefix}[${i}]`, out));
    else for (const [k, v] of Object.entries(data)) flattenData(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (prefix) {
    out[prefix] = data;
  }
  return out;
}

/**
 * Turn a resolved text back into a {{binding}} when it equals a data value
 * (or a FILTERS.upper/lower/title of one). `used` (a Set of already-bound
 * paths) makes repeated values — e.g. the same grade in several table rows —
 * bind to successive paths instead of all to the first. Returns the input
 * unchanged when nothing matches.
 */
export function rebindText(content, data, used) {
  if (!content || !String(content).trim()) return content;
  const flat = flattenData(data);
  const pick = (test) => {
    let best = null;
    for (const [path, v] of Object.entries(flat)) {
      const s = String(v ?? '');
      if (!s) continue;
      const binding = test(path, s);
      if (!binding) continue;
      const unused = !used || !used.has(path);
      if (!best || s.length > best.s.length || (s.length === best.s.length && unused && !best.unused)) best = { s, binding, unused };
    }
    return best?.binding || null;
  };
  let b = pick((path, s) => content === s ? `{{${path}}}` : null);
  if (!b) b = pick((path, s) => {
    for (const f of ['upper', 'lower', 'title']) if (content === FILTERS[f](s)) return `{{${path} | ${f}}}`;
    return null;
  });
  if (b && used) { const m = /\{\{\s*([^}|]+)/.exec(b); if (m) used.add(m[1].trim()); }
  return b || content;
}

/**
 * Turn a resolved image href back into a {{binding}} when it equals a data
 * value. Mirrors rebindText: the rendered <image> carries the resolved data:
 * URI, and storing that baked string would freeze the image — editing the
 * data field (logo, photo, signature…) would no longer update it. Returns
 * the input unchanged when nothing matches.
 */
export function rebindImage(href, data, used) {
  if (!href || typeof href !== 'string') return href;
  const flat = flattenData(data);
  let best = null;
  for (const [path, v] of Object.entries(flat)) {
    if (String(v ?? '') !== href) continue;
    const unused = !used || !used.has(path);
    if (!best || (unused && !best.unused)) best = { path, unused };
  }
  if (!best) return href;
  if (used) used.add(best.path);
  return `{{${best.path}}}`;
}

/** Rebind the <text> nodes of an SVG string (live-text export) to {{...}}
 *  placeholders where they match the data. Returns the reserialized SVG. */
export function rebindSvg(src, data) {
  const root = parseXML(src);
  const used = new Set();
  const walk = (el) => {
    if (typeof el === 'string') return;
    if (el.tag === 'text') {
      const content = el.text;
      const bound = rebindText(content, data, used);
      if (bound !== content) { hoistPosition(el); el.children = [bound]; return; }
      const collapsed = content.replace(/\s+/g, ' ').trim();
      if (collapsed && collapsed !== content) {
        const bound2 = rebindText(collapsed, data, used);
        if (bound2 !== collapsed) { hoistPosition(el); el.children = [bound2]; }
      }
      return;
    }
    for (const c of el.children || []) walk(c);
  };
  walk(root);
  return root.toString({ indent: '  ' });
}

// ---- affine transforms ---------------------------------------------------------------
function parseTransform(t) {
  let m = { ...IDENTITY };
  if (!t) return m;
  const re = /(\w+)\(([^)]*)\)/g;
  let mm;
  while ((mm = re.exec(t))) {
    const args = mm[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    let n;
    if (mm[1] === 'translate') n = { a: 1, b: 0, c: 0, d: 1, e: args[0] || 0, f: args[1] || 0 };
    else if (mm[1] === 'scale') n = { a: args[0], b: 0, c: 0, d: args[1] ?? args[0], e: 0, f: 0 };
    else if (mm[1] === 'rotate') {
      const ang = (args[0] || 0) * Math.PI / 180, cos = Math.cos(ang), sin = Math.sin(ang);
      const cx = args[1] || 0, cy = args[2] || 0;
      n = { a: cos, b: sin, c: -sin, d: cos, e: cx - cx * cos + cy * sin, f: cy - cx * sin - cy * cos };
    } else if (mm[1] === 'matrix') n = { a: args[0], b: args[1], c: args[2], d: args[3], e: args[4], f: args[5] };
    else continue;
    m = multiply(m, n);
  }
  return m;
}
function multiply(m1, m2) {
  return {
    a: m1.a * m2.a + m1.c * m2.b, b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d, d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e, f: m1.b * m2.e + m1.d * m2.f + m1.f
  };
}
const applyPoint = (m, x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
const det = (m) => m.a * m.d - m.b * m.c;
/**
 * Split a transform into the matrix to apply to the geometry and a designer
 * `rotate` angle. Flips (negative determinant) and shears are baked into the
 * geometry; a pure rotation (positive determinant, uniform scale) becomes
 * the element's rotate field. No template uses rotate in a group transform,
 * so the rotation path is best-effort.
 */
function decompose(m) {
  const eps = 1e-9;
  if (Math.abs(m.b) < eps && Math.abs(m.c) < eps) return { m, rotate: 0 };
  if (det(m) > 0 && Math.abs(m.a - m.d) < 1e-6 && Math.abs(m.b + m.c) < 1e-6) {
    const s = Math.hypot(m.a, m.b);
    return { m: { a: s, b: 0, c: 0, d: s, e: m.e, f: m.f }, rotate: r2(Math.atan2(m.b, m.a) * 180 / Math.PI) };
  }
  return { m, rotate: 0 };
}
function bboxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: r2(x0), y: r2(y0), w: r2(Math.max(0, x1 - x0)), h: r2(Math.max(0, y1 - y0)) };
}

// ---- SVG path data: parse, transform, bbox -------------------------------------------
const PATH_NEED = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
function parsePath(d) {
  const tokens = String(d).match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
  const segs = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i++];
    if (!/[A-Za-z]/.test(tok)) continue;
    const cmd = tok, C = cmd.toUpperCase();
    if (C === 'Z') { segs.push({ cmd: 'Z', args: [] }); continue; }
    const n = PATH_NEED[C];
    if (!n) continue;
    let first = true;
    while (i < tokens.length && !/[A-Za-z]/.test(tokens[i])) {
      const args = [];
      for (let k = 0; k < n && i < tokens.length && !/[A-Za-z]/.test(tokens[i]); k++) args.push(parseFloat(tokens[i++]));
      if (args.length < n) break;
      segs.push({ cmd: (C === 'M' && !first) ? (cmd === 'm' ? 'l' : 'L') : cmd, args });
      first = false;
    }
  }
  return segs;
}
/** Transform path data to absolute coordinates under matrix m. Returns
 *  { d, bbox } where bbox covers the segment ENDPOINTS only (arc radii and
 *  control points are not coordinates). Null when the path has no segments. */
function transformPath(d, m) {
  const segs = parsePath(d);
  if (!segs.length) return null;
  const dDet = det(m), sx = Math.hypot(m.a, m.b), sy = Math.hypot(m.c, m.d);
  const f = (n) => { const r = Math.round(n * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
  const P = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  let cx = 0, cy = 0, ox = 0, oy = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const mark = (x, y) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  const out = [];
  for (const s of segs) {
    const rel = s.cmd === s.cmd.toLowerCase();
    const C = s.cmd.toUpperCase();
    const a = s.args;
    if (C === 'Z') { out.push('Z'); cx = ox; cy = oy; continue; }
    const abs = (x, y) => rel ? [cx + x, cy + y] : [x, y];
    if (C === 'M' || C === 'L' || C === 'T') {
      const [x, y] = abs(a[0], a[1]);
      const [px, py] = P(x, y);
      out.push(`${C}${f(px)} ${f(py)}`);
      if (C === 'M') { ox = x; oy = y; }
      cx = x; cy = y; mark(px, py);
    } else if (C === 'H') {
      const x = rel ? cx + a[0] : a[0];
      const [px, py] = P(x, cy);
      out.push(`L${f(px)} ${f(py)}`); cx = x; mark(px, py);
    } else if (C === 'V') {
      const y = rel ? cy + a[0] : a[0];
      const [px, py] = P(cx, y);
      out.push(`L${f(px)} ${f(py)}`); cy = y; mark(px, py);
    } else if (C === 'C') {
      const [x1, y1, x2, y2, x, y] = a;
      const [ax1, ay1] = abs(x1, y1), [ax2, ay2] = abs(x2, y2), [ax, ay] = abs(x, y);
      const [p1x, p1y] = P(ax1, ay1), [p2x, p2y] = P(ax2, ay2), [px, py] = P(ax, ay);
      out.push(`C${f(p1x)} ${f(p1y)} ${f(p2x)} ${f(p2y)} ${f(px)} ${f(py)}`);
      cx = ax; cy = ay; mark(px, py);
    } else if (C === 'S' || C === 'Q') {
      const [x1, y1, x, y] = a;
      const [ax1, ay1] = abs(x1, y1), [ax, ay] = abs(x, y);
      const [p1x, p1y] = P(ax1, ay1), [px, py] = P(ax, ay);
      out.push(`${C}${f(p1x)} ${f(p1y)} ${f(px)} ${f(py)}`);
      cx = ax; cy = ay; mark(px, py);
    } else if (C === 'A') {
      const [rx, ry, rot, laf, sf, x, y] = a;
      const [ax, ay] = abs(x, y);
      const [px, py] = P(ax, ay);
      const sweep = dDet < 0 ? (sf ? 0 : 1) : sf; // a reflection reverses the sweep
      out.push(`A${f(rx * sx)} ${f(ry * sy)} ${f(rot)} ${laf} ${sweep} ${f(px)} ${f(py)}`);
      cx = ax; cy = ay; mark(px, py);
    }
  }
  if (!out.length || !Number.isFinite(minX)) return null;
  return { d: out.join(' '), bbox: { x: r2(minX), y: r2(minY), w: r2(maxX - minX), h: r2(maxY - minY) } };
}

// ---- paints ----------------------------------------------------------------------------
function stopsOf(g) {
  return (g.children || []).filter(c => c.tag === 'stop').map(s => ({
    o: num(s.attrs.offset, 0), c: s.attrs['stop-color'] || '#000000',
    a: s.attrs['stop-opacity'] !== undefined ? num(s.attrs['stop-opacity'], 1) : 1
  }));
}
function collectDefs(page) {
  const defs = new Map();
  for (const d of page.defs?.children || []) {
    if (d.tag === 'linearGradient') {
      const x1 = num(d.attrs.x1), y1 = num(d.attrs.y1), x2 = num(d.attrs.x2), y2 = num(d.attrs.y2);
      // Inverse of the engine's linearGradient angle convention:
      // dx = sin(a), dy = -cos(a) -> a = atan2(dx, -dy).
      const angle = ((Math.round(Math.atan2(x2 - x1, -(y2 - y1)) * 180 / Math.PI) % 360) + 360) % 360;
      defs.set(d.attrs.id, { kind: 'linear', angle, stops: stopsOf(d) });
    } else if (d.tag === 'radialGradient') {
      // Keep the geometry: the default r is 50%, but a template may set a
      // wider vignette (the certificate uses r 75%). Dropping it made the
      // Designer's vignette cover far more of the page in pale gold.
      defs.set(d.attrs.id, { kind: 'radial', stops: stopsOf(d),
        cx: d.attrs.cx !== undefined ? String(d.attrs.cx) : undefined,
        cy: d.attrs.cy !== undefined ? String(d.attrs.cy) : undefined,
        r: d.attrs.r !== undefined ? String(d.attrs.r) : undefined });
    } else if (d.tag === 'pattern') {
      // Capture the tile so a pattern fill can be rebuilt in the designer
      // instead of dropped (the certificate's mesh background). Only simple
      // shape children are kept; a tile with anything else still drops.
      const items = [];
      let ok = true;
      for (const ch of d.children || []) {
        if (typeof ch === 'string') continue;
        if (!['path', 'rect', 'circle', 'ellipse', 'polygon', 'line'].includes(ch.tag)) { ok = false; break; }
        items.push({ tag: ch.tag, attrs: { ...ch.attrs } });
      }
      defs.set(d.attrs.id, ok && items.length
        ? { kind: 'pattern', w: num(d.attrs.width, 0), h: num(d.attrs.height, 0), items }
        : { kind: 'pattern' });
    }
  }
  return defs;
}
function midStopColor(stops) {
  if (!stops?.length) return '#000000';
  let best = stops[0];
  for (const s of stops) if (Math.abs(s.o - 0.5) < Math.abs(best.o - 0.5)) best = s;
  return best.c;
}
/** Resolve a fill to a designer paint, or null for no fill.
 *  Returns { drop: 'pattern-fill' } for pattern fills (caller drops it). */
function paintFor(fill, defs) {
  if (!fill || fill === 'none') return null;
  const m = /^url\(#([^)]+)\)$/.exec(String(fill).trim());
  if (m) {
    const def = defs.get(m[1]);
    if (!def) return solid('#000000');
    if (def.kind === 'pattern') return def.items ? { type: 'pattern', w: def.w, h: def.h, items: def.items } : { drop: 'pattern-fill' };
    if (def.kind === 'linear') return { type: 'linear', angle: def.angle, stops: def.stops };
    if (def.kind === 'radial') return { type: 'radial', stops: def.stops, cx: def.cx, cy: def.cy, r: def.r };
    return solid('#000000');
  }
  return solid(fill);
}
/** Designer strokes are flat colours; a gradient stroke is approximated by
 *  the stop nearest the middle. Returns null for no stroke. */
function strokeFor(el, defs, ctx) {
  const a = el.attrs;
  if (!a.stroke || a.stroke === 'none') return null;
  let color = a.stroke;
  const m = /^url\(#([^)]+)\)$/.exec(String(a.stroke).trim());
  if (m) {
    const def = defs.get(m[1]);
    color = def && (def.kind === 'linear' || def.kind === 'radial') ? midStopColor(def.stops) : '#000000';
    if (ctx?.stats && def && (def.kind === 'linear' || def.kind === 'radial')) ctx.stats.gradientStrokes = (ctx.stats.gradientStrokes || 0) + 1;
  }
  const width = num(a['stroke-width'], 1);
  if (width <= 0) return null;
  return { color, width: r2(width), dash: a['stroke-dasharray'] || '' };
}
const opOf = (el) => Math.max(0, Math.min(1, el.attrs.opacity !== undefined ? r2(num(el.attrs.opacity, 1)) : 1));
const drop = (ctx, reason) => { ctx.stats.dropped[reason] = (ctx.stats.dropped[reason] || 0) + 1; };

// ---- per-type conversion -----------------------------------------------------------------
function convertRect(el, m, ctx) {
  const a = el.attrs;
  const fill = paintFor(a.fill, ctx.defs);
  if (fill?.drop) { drop(ctx, fill.drop); return null; }
  const { m: mm, rotate } = decompose(m);
  const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height);
  const box = bboxOf([[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => applyPoint(mm, px, py)));
  return newElement('rect', { x: box.x, y: box.y, w: box.w, h: box.h, fill: fill || null, stroke: strokeFor(el, ctx.defs, ctx), radius: num(a.rx, 0), opacity: opOf(el), rotate });
}
function convertEllipse(el, m, ctx, isCircle) {
  const a = el.attrs;
  const fill = paintFor(a.fill, ctx.defs);
  if (fill?.drop) { drop(ctx, fill.drop); return null; }
  const { m: mm, rotate } = decompose(m);
  const rx = isCircle ? num(a.r) : num(a.rx), ry = isCircle ? num(a.r) : num(a.ry);
  const [px, py] = applyPoint(mm, num(a.cx), num(a.cy));
  const w = rx * 2 * Math.hypot(mm.a, mm.b), h = ry * 2 * Math.hypot(mm.c, mm.d);
  return newElement('ellipse', { x: r2(px - w / 2), y: r2(py - h / 2), w: r2(w), h: r2(h), fill: fill || null, stroke: strokeFor(el, ctx.defs, ctx), opacity: opOf(el), rotate });
}
function convertLine(el, m, ctx) {
  const a = el.attrs;
  const { m: mm, rotate } = decompose(m);
  const [x1, y1] = applyPoint(mm, num(a.x1), num(a.y1));
  const [x2, y2] = applyPoint(mm, num(a.x2), num(a.y2));
  if (Math.abs(y2 - y1) > 0.01) { drop(ctx, 'non-horizontal-line'); return null; }
  return newElement('line', { x: r2(Math.min(x1, x2)), y: r2(y1), w: r2(Math.abs(x2 - x1)), stroke: strokeFor(el, ctx.defs, ctx) || { color: '#000000', width: 1, dash: '' }, opacity: opOf(el), rotate });
}
function convertPolygon(el, m, ctx) {
  const a = el.attrs;
  const fill = paintFor(a.fill, ctx.defs);
  if (fill?.drop) { drop(ctx, fill.drop); return null; }
  const { m: mm, rotate } = decompose(m);
  const raw = String(a.points || '').trim().split(/[\s,]+/).map(Number).filter(n => Number.isFinite(n));
  if (raw.length < 4) { drop(ctx, 'degenerate-shape'); return null; }
  const pts = [];
  for (let i = 0; i + 1 < raw.length; i += 2) pts.push(applyPoint(mm, raw[i], raw[i + 1]));
  const box = bboxOf(pts);
  if (box.w < 0.01 || box.h < 0.01) { drop(ctx, 'degenerate-shape'); return null; }
  return newElement('polygon', { x: box.x, y: box.y, w: box.w, h: box.h, ow: box.w, oh: box.h,
    points: pts.map(([px, py]) => [r2(px - box.x), r2(py - box.y)]),
    fill: fill || null, stroke: strokeFor(el, ctx.defs, ctx), opacity: opOf(el), rotate });
}
function convertPath(el, m, ctx) {
  const a = el.attrs;
  const fill = paintFor(a.fill, ctx.defs);
  if (fill?.drop) { drop(ctx, fill.drop); return null; }
  const { m: mm, rotate } = decompose(m);
  const t = transformPath(a.d || '', mm);
  if (!t || t.bbox.w < 0.01 || t.bbox.h < 0.01) { drop(ctx, 'degenerate-shape'); return null; }
  // The designer's path element stores `d` in bbox-local coordinates: the
  // group in drawElement translates by (x, y) and scales by (w/ow, h/oh).
  // transformPath returns absolute coordinates, so shift the path so its
  // bbox origin is (0,0); otherwise every path is double-translated and
  // paths far from the origin land off the page (the certificate's corner
  // arcs: only the top-left one stayed visible, shifted by its own origin).
  const local = transformPath(t.d, { a: 1, b: 0, c: 0, d: 1, e: -t.bbox.x, f: -t.bbox.y });
  const d = local ? local.d : t.d;
  return newElement('path', { x: t.bbox.x, y: t.bbox.y, w: t.bbox.w, h: t.bbox.h, ow: t.bbox.w, oh: t.bbox.h, d,
    fill: fill || null, stroke: strokeFor(el, ctx.defs, ctx), opacity: opOf(el), rotate });
}
function convertImage(el, m, ctx) {
  const a = el.attrs;
  const { m: mm, rotate } = decompose(m);
  const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height);
  const box = bboxOf([[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => applyPoint(mm, px, py)));
  const fit = a.preserveAspectRatio === 'xMidYMid slice' ? 'cover' : a.preserveAspectRatio === 'none' ? 'fill' : 'contain';
  // clip-path is noted but not converted (designer clip is circle/radius only).
  if (a['clip-path']) drop(ctx, 'clip-path');
  // Keep the {{binding}} when the rendered href is a data value (a logo,
  // photo or signature set from the gallery): a baked data: URI would never
  // update when the data field changes.
  const src = rebindImage(a.href || a['xlink:href'] || null, ctx.data, ctx.used);
  return newElement('image', { x: box.x, y: box.y, w: box.w, h: box.h, src, fit, opacity: opOf(el), rotate });
}
function measureWidth(text, opts, ctx) {
  try {
    return Math.max(8, ctx.scratch.measureText(text, opts).width);
  } catch {
    return Math.max(8, text.length * (opts.size || 14) * 0.6);
  }
}
/** Distance from the first baseline up to the top of the first line's box,
 *  from the engine's own metrics (font ascent/descent + line-height). The old
 *  size*0.8 constant put every text too low, by more the larger the font
 *  (130px Cinzel landed ~20px low). Falls back to the constant when the font
 *  cannot be resolved. */
function firstLineAbove(o, ctx) {
  try {
    const style = { 'font-family': o.family, 'font-weight': o.weight, 'font-style': o.italic ? 'italic' : 'normal', 'font-size': o.size, 'line-height': { mult: o.lineHeight } };
    return ctx.scratch.layout.metrics(style).above;
  } catch {
    return o.size * 0.8;
  }
}
/** The live-text export stores a <text>'s position only on its <tspan x y>
/// children and strips x/y from the parent. Replacing the tspans with a plain
/// binding would leave the parent with no coordinates, so fromSVG would lay
/// it out at (0,0) — every rebound text piling up in the top-left corner.
/// Hoist the first tspan's position onto the parent first. */
function hoistPosition(el) {
  const first = (el.children || []).find(c => typeof c !== 'string' && c.tag === 'tspan');
  if (!first) return;
  if (first.attrs.x !== undefined) el.attrs.x = first.attrs.x;
  if (first.attrs.y !== undefined) el.attrs.y = first.attrs.y;
}
function convertText(el, m, ctx) {
  const a = el.attrs;
  const content = el.text || '';
  if (!content.trim()) return null; // invisible; nothing to preserve
  const fill = paintFor(a.fill, ctx.defs);
  if (fill?.drop) { drop(ctx, fill.drop); return null; }
  const { m: mm, rotate } = decompose(m);
  const size = num(a['font-size'], 14);
  const family = String(a['font-family'] || 'Poppins').split(',')[0].trim() || 'Poppins';
  const weight = a['font-weight'] !== undefined ? num(a['font-weight'], 400) : 400;
  const italic = a['font-style'] === 'italic';
  const lineHeight = num(a['line-height'], 1.3);
  const letterSpacing = num(a['letter-spacing'], 0);
  const [ax, ay] = applyPoint(mm, num(a.x), num(a.y));
  const top = ay - firstLineAbove({ family, size, weight, italic, lineHeight }, ctx); // engine y is the baseline; designer y is the box top
  let w, align, x;
  if (a['inline-size'] !== undefined) {
    w = num(a['inline-size']);
    align = a['text-align'] || 'left';
    x = ax;
  } else {
    // Headroom: the designer renders text through textBlock, which wraps at
    // the box width. A width exactly equal to the measured text is a boundary
    // condition — any measurement difference between measureText and the
    // layout wraps the last word onto a second line ("D. Mbeki" -> "D." /
    // "Mbeki", "Northfield Academy" -> "Northfield" / "Academy"). Give it
    // room to stay on one line. Safe for every anchor: the rendered position
    // is set by the anchor point and alignment, not by the box width.
    // Italic must be passed to the measurement (an italic string is wider).
    w = Math.ceil(measureWidth(content, { font: family, size, weight, italic, letterSpacing }, ctx) * 1.05) + 4;
    const anchor = a['text-anchor'] || 'start';
    if (anchor === 'middle') { align = 'center'; x = ax - w / 2; }
    else if (anchor === 'end') { align = 'right'; x = ax - w; }
    else { align = 'left'; x = ax; }
  }
  const bound = rebindText(content, ctx.data, ctx.used);
  if (bound !== content) ctx.stats.rebound++;
  else ctx.stats.static++;
  return newElement('text', {
    x: r2(x), y: r2(top), w: r2(Math.max(8, w)), h: 40, autoH: true,
    fill: fill || solid('#111827'),
    text: { content: bound, font: family, size: r2(size), weight, italic, align,
      lineHeight, letterSpacing: r2(letterSpacing), transform: 'none',
      underline: a['text-decoration'] === 'underline', valign: 'top' },
    opacity: opOf(el), rotate, name: content.trim().slice(0, 28) || 'Text'
  });
}

const CONVERTERS = {
  rect: convertRect,
  ellipse: (el, m, ctx) => convertEllipse(el, m, ctx, false),
  circle: (el, m, ctx) => convertEllipse(el, m, ctx, true),
  line: convertLine, polygon: convertPolygon, path: convertPath, text: convertText, image: convertImage
};
function walkEl(el, m, ctx, out) {
  if (typeof el === 'string') return;
  const tag = el.tag;
  if (tag === 'defs' || tag === 'linearGradient' || tag === 'radialGradient' || tag === 'pattern' || tag === 'clipPath' || tag === 'stop') return;
  if (tag === 'g') {
    const m2 = multiply(m, parseTransform(el.attrs.transform));
    for (const c of el.children || []) walkEl(c, m2, ctx, out);
    return;
  }
  if (tag === 'a') { // link wrapper: unwrap, keep the children
    for (const c of el.children || []) walkEl(c, m, ctx, out);
    return;
  }
  if (tag === 'svg') { drop(ctx, 'nested-svg'); return; }
  const conv = CONVERTERS[tag];
  if (!conv) { drop(ctx, 'unsupported-tag:' + tag); return; }
  const e = conv(el, m, ctx);
  if (e) {
    out.push(e);
    ctx.stats.converted[e.type] = (ctx.stats.converted[e.type] || 0) + 1;
  }
}
function walkPage(page, ctx) {
  const defs = collectDefs(page);
  const pctx = { ...ctx, defs };
  const tree = page.tree();
  let background = solid('#ffffff');
  const elements = [];
  for (const child of tree.children || []) {
    if (child.tag === 'defs') continue;
    if (child.tag === 'g' && child.attrs['data-layer'] === 'background') {
      const r = (child.children || []).find(c => c.tag === 'rect');
      if (r) {
        const p = paintFor(r.attrs.fill, defs);
        if (p && !p.drop) background = p;
      }
      continue;
    }
    walkEl(child, IDENTITY, pctx, elements);
  }
  return { background, elements };
}

// ---- entry points --------------------------------------------------------------------------
/** Convert a library template into { project, stats }. `theme` is the merged
 *  theme object (or undefined for the template's default). */
export function convertTemplate(name, data = {}, theme) {
  const t = Folio.template(name);
  const fullData = { ...clone(t.sample), ...clone(data || {}) };
  const opts = { fontRegistry: registry };
  if (theme) opts.theme = theme;
  const doc = Folio.fromTemplate(name, clone(fullData), opts);
  const stats = { converted: {}, dropped: {}, rebound: 0, static: 0 };
  const ctx = { data: fullData, stats, used: new Set(), scratch: new Folio({ fontRegistry: registry }) };
  const pages = doc.pages.map((page) => {
    const { background, elements } = walkPage(page, ctx);
    return { id: uid(), background, elements };
  });
  const project = {
    name: t.title || name,
    width: r2(doc.pages[0]?.width || 793.7),
    height: r2(doc.pages[0]?.height || 1122.5),
    pages,
    data: clone(fullData),
    fonts: [],
    // Which template (and theme) this project came from, so the Spec carries
    // it. Spec::buildDoc ignores the extra keys.
    template: name,
    theme: theme ? clone(theme) : undefined
  };
  return { project, stats };
}
/** Convert a library template into a designer project (just the project). */
export function projectFromTemplate(name, data, theme) {
  return convertTemplate(name, data, theme).project;
}
