// Designer document model + the renderer that turns it into a Folio document.
import { newDoc } from './engine.js';
import { FILTERS } from '@andojoks/folio-studio-js';
import { uid, clone } from './util.js';

export const PAGE_PRESETS = { A4: [793.7, 1122.5], 'A4 landscape': [1122.5, 793.7], A5: [559.4, 793.7], A6: [396.9, 559.4], Letter: [816, 1056], 'Letter landscape': [1056, 816],
  'ID card': [324, 204], 'Business card': [336, 192], 'Square 1080': [1080, 1080], 'Slide 16:9': [1280, 720] };

export const solid = (color) => ({ type: 'solid', color });
const fmt = (n) => { const s = (+n).toFixed(3); return s.indexOf('.') < 0 ? s : s.replace(/0+$/, '').replace(/\.$/, ''); };
export function getPath(data, path) {
  let cur = data;
  for (const m of String(path).matchAll(/([^.[\]]+)|\[(\d+)\]/g)) { if (cur == null) return undefined; cur = cur[m[1] ?? m[2]]; }
  return cur;
}
/** {{path | filter arg}} substitution (same dialect as Folio SVG templates). */
export function bindText(str, data) {
  return String(str).replace(/\{\{\s*([^}|]+?)\s*(?:\|\s*([^}]+?))?\s*\}\}/g, (m, p, f) => {
    let v = getPath(data, p.trim());
    if (f) for (const part of f.split('|')) { const [n, ...a] = part.trim().split(/\s+/); if (FILTERS[n]) v = FILTERS[n](v ?? '', ...a); }
    return v == null ? '' : String(v);
  });
}

const DEFAULTS = {
  rect: () => ({ w: 220, h: 130, fill: solid('#4f46e5'), stroke: null, radius: 0 }),
  ellipse: () => ({ w: 160, h: 160, fill: solid('#f59e0b'), stroke: null }),
  line: () => ({ w: 240, h: 0, fill: null, stroke: { color: '#111827', width: 3, dash: '' } }),
  polygon: () => ({ w: 160, h: 160, fill: solid('#10b981'), stroke: null, sides: 5, inner: 1 }),
  path: () => ({ w: 120, h: 120, d: '', ow: 120, oh: 120, fill: solid('#111827'), stroke: null }),
  text: () => ({ w: 320, h: 40, autoH: true, fill: solid('#111827'),
    text: { content: 'Your text here', font: 'Poppins', size: 26, weight: 400, italic: false, align: 'left', lineHeight: 1.3, letterSpacing: 0, transform: 'none', underline: false, valign: 'top' } }),
  image: () => ({ w: 240, h: 180, src: null, fit: 'contain', clip: 0 }),
  table: () => ({ w: 480, h: 120, columns: [{ key: 'a', title: 'Item', width: '2*', align: 'left' }, { key: 'b', title: 'Qty', width: '60', align: 'center' }, { key: 'c', title: 'Price', width: '80', align: 'right' }],
    rows: [{ a: 'First item', b: '2', c: '$10.00' }, { a: 'Second item', b: '1', c: '$24.50' }], rowsKey: '', font: 'Poppins', fontSize: 11, color: '#111827', headerFill: '#1e293b', headerColor: '#ffffff', zebra: '#f3f4f6', border: '#e5e7eb', padding: 7 })
};
const NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', polygon: 'Polygon', path: 'Path', text: 'Text', image: 'Image', table: 'Table' };
export function newElement(type, over = {}) {
  const base = DEFAULTS[type]();
  // Merge a nested `text` override instead of replacing the whole text
  // object, so callers can pass just { content, size } and keep the rest
  // (font, align, line height…). A full text object merges identically.
  const text = base.text && over.text ? { ...base.text, ...over.text } : undefined;
  return { id: uid(), type, name: NAMES[type], x: 80, y: 80, rotate: 0, opacity: 1, locked: false, hidden: false, ...base, ...over, ...(text ? { text } : {}) };
}
export const newPage = (bg = '#ffffff') => ({ id: uid(), background: solid(bg), elements: [] });
export function newProject(w = 793.7, h = 1122.5) {
  return { name: 'Untitled design', width: w, height: h, pages: [newPage()], data: { name: 'Ada Lovelace', title: 'Mathematician' }, fonts: [], assets: [] };
}

export function polyPoints(x, y, w, h, n, inner) {
  const cx = x + w / 2, cy = y + h / 2, star = inner < 0.999, N = star ? n * 2 : n, pts = [];
  for (let i = 0; i < N; i++) { const a = -Math.PI / 2 + 2 * Math.PI * i / N, r = star && i % 2 ? inner : 1; pts.push([+(cx + w / 2 * r * Math.cos(a)).toFixed(2), +(cy + h / 2 * r * Math.sin(a)).toFixed(2)]); }
  return pts;
}
export const dashArr = (d) => String(d || '').split(/[\s,]+/).map(Number).filter(n => n > 0);

/** Replay one captured pattern-tile shape onto the tile canvas. */
function drawTileItem(t, item) {
  const a = item.attrs || {};
  const fill = a.fill && a.fill !== 'none' ? a.fill : 'none';
  const stroke = a.stroke && a.stroke !== 'none' ? a.stroke : undefined;
  const sw = a['stroke-width'] !== undefined ? +a['stroke-width'] : undefined;
  const so = a['stroke-opacity'] !== undefined ? +a['stroke-opacity'] : undefined;
  const o = { fill, ...(stroke ? { stroke } : {}), ...(sw !== undefined ? { strokeWidth: sw } : {}), ...(so !== undefined ? { strokeOpacity: so } : {}) };
  switch (item.tag) {
    case 'path': t.path(a.d || '', o); break;
    case 'rect': t.rect(+a.x || 0, +a.y || 0, +a.width || 0, +a.height || 0, o); break;
    case 'circle': t.circle(+a.cx || 0, +a.cy || 0, +a.r || 0, o); break;
    case 'ellipse': t.ellipse(+a.cx || 0, +a.cy || 0, +a.rx || 0, +a.ry || 0, o); break;
    case 'polygon': {
      const raw = String(a.points || '').trim().split(/[\s,]+/).map(Number).filter(n => Number.isFinite(n));
      const pts = [];
      for (let i = 0; i + 1 < raw.length; i += 2) pts.push([raw[i], raw[i + 1]]);
      t.polygon(pts, o); break;
    }
    case 'line': t.line(+a.x1 || 0, +a.y1 || 0, +a.x2 || 0, +a.y2 || 0, { stroke: stroke || '#000', strokeWidth: sw || 1 }); break;
    default: break;
  }
}

export function paintOf(c, pt) {
  if (!pt) return 'none';
  if (pt.type === 'solid') return pt.color;
  if (pt.type === 'pattern') {
    return c.pattern(pt.w, pt.h, (t) => { for (const item of pt.items || []) drawTileItem(t, item); });
  }
  const stops = pt.stops.map(s => [s.o, s.c, s.a ?? 1]);
  if (pt.type === 'linear') return c.linearGradient(stops, { angle: pt.angle ?? 180 });
  if (pt.type === 'radial') {
    const o = {};
    if (pt.cx !== undefined) o.cx = pt.cx;
    if (pt.cy !== undefined) o.cy = pt.cy;
    if (pt.r !== undefined) o.r = pt.r;
    return c.radialGradient(stops, o);
  }
  return pt.color || 'none';
}

/** Draw one element onto page `p`. Returns its measured {w,h}. */
export function drawElement(p, e, data, raw = false) {
  const needG = e.rotate || e.opacity < 1;
  const g = needG ? p.group(e.opacity < 1 ? { opacity: e.opacity } : {}) : p;
  const st = e.stroke && e.stroke.width > 0 ? { stroke: e.stroke.color, strokeWidth: e.stroke.width, dash: dashArr(e.stroke.dash).length ? dashArr(e.stroke.dash) : undefined } : {};
  const fill = () => paintOf(g, e.fill);
  let h = e.h;
  switch (e.type) {
    case 'rect': g.rect(e.x, e.y, e.w, e.h, { fill: fill(), radius: e.radius || undefined, ...st }); break;
    case 'ellipse': g.ellipse(e.x + e.w / 2, e.y + e.h / 2, e.w / 2, e.h / 2, { fill: fill(), ...st }); break;
    case 'line': g.line(e.x, e.y, e.x + e.w, e.y, { stroke: e.stroke?.color || '#000', strokeWidth: e.stroke?.width || 1, dash: dashArr(e.stroke?.dash).length ? dashArr(e.stroke.dash) : undefined, strokeLinecap: 'round' }); h = 0; break;
    case 'polygon': {
      // Custom shape from a template: explicit points, relative to the bbox
      // origin, drawn inside a group that maps the stored bbox onto x/y/w/h.
      // Without points, the classic sides/inner polygon (star) is drawn.
      if (e.points) {
        const ig = g.group({ transform: `translate(${fmt(e.x)} ${fmt(e.y)}) scale(${fmt(e.w / (e.ow || e.w))} ${fmt(e.h / (e.oh || e.h))})` });
        ig.polygon(e.points, { fill: fill(), strokeLinejoin: 'round', ...st });
      } else g.polygon(polyPoints(e.x, e.y, e.w, e.h, Math.max(3, e.sides | 0), e.inner ?? 1), { fill: fill(), strokeLinejoin: 'round', ...st });
      break;
    }
    case 'path': {
      // Freeform path: `d` stays in original coordinates; the group maps the
      // stored bbox (ow/oh) onto x/y/w/h, so the path scales with its box.
      const ig = g.group({ transform: `translate(${fmt(e.x)} ${fmt(e.y)}) scale(${fmt(e.w / (e.ow || e.w))} ${fmt(e.h / (e.oh || e.h))})` });
      ig.path(e.d || '', { fill: fill(), ...st });
      break;
    }
    case 'text': {
      const t = e.text, content = raw ? t.content : bindText(t.content, data);
      const r = g.textBlock(content, { x: e.x, y: e.y, width: Math.max(8, e.w), height: e.autoH ? undefined : e.h, valign: e.autoH ? undefined : t.valign, align: t.align,
        font: t.font, size: t.size, weight: t.weight, italic: t.italic, color: fill(), lineHeight: t.lineHeight, letterSpacing: t.letterSpacing,
        textTransform: t.transform !== 'none' ? t.transform : undefined, underline: t.underline });
      h = e.autoH ? r.height : e.h; break;
    }
    case 'image': {
      let src = e.src;
      if (src && /^\{\{/.test(src)) src = raw ? null : bindText(src, data);
      if (src) g.image(src, e.x, e.y, e.w, e.h, { fit: e.fit, clip: e.clip === 'circle' ? 'circle' : (+e.clip > 0 ? +e.clip : undefined) });
      break;
    }
    case 'table': {
      const rows = e.rowsKey ? (getPath(data, e.rowsKey) || []) : e.rows;
      const r = g.table({ x: e.x, y: e.y, width: e.w, rows: Array.isArray(rows) ? rows : [],
        columns: e.columns.map(c => ({ key: c.key, title: c.title, align: c.align, width: /^\d+(\.\d+)?$/.test(String(c.width)) ? +c.width : (c.width || '1*') })),
        font: e.font, fontSize: e.fontSize, color: e.color, padding: [e.padding, e.padding + 3], headerStyle: { fill: e.headerFill, color: e.headerColor }, zebra: e.zebra || undefined, border: e.border });
      h = r.height; break;
    }
  }
  if (e.rotate) g.el.attrs.transform = `rotate(${e.rotate} ${+(e.x + e.w / 2).toFixed(2)} ${+(e.y + h / 2).toFixed(2)})`;
  return { w: e.w, h };
}

/** Build a Folio document from a project. raw=true keeps {{placeholders}} in text (for SVG template export). */
export function buildDoc(P, data, { raw = false } = {}) {
  const doc = newDoc({ size: [P.width, P.height], margin: 0, title: P.name });
  const measured = {};
  for (const pg of P.pages) {
    const p = doc.addPage();
    if (pg.background) p.background(paintOf(p, pg.background));
    for (const e of pg.elements) if (!e.hidden) measured[e.id] = drawElement(p, e, data, raw);
  }
  return { doc, measured };
}
export { clone };
