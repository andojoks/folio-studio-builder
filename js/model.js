// Designer document model + the renderer that turns it into a Folio document.
import { newDoc, registry } from './engine.js';
import { FILTERS } from '@andojoks/folio-studio-js';
import { uid, clone } from './util.js';
import { resolveDocOptions, validateProjectShape, FolioDocError, DOC_PRESETS } from './doc-options.js';
export { resolveDocOptions, validateProjectShape, FolioDocError, DOC_PRESETS };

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
  return { name: 'Untitled design', width: w, height: h, pages: [newPage()], data: { name: 'Ada Lovelace', title: 'Mathematician' }, fonts: [], assets: [], preset: 'strict', docOptions: {} };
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

/** Build a Folio document from a project. raw=true keeps {{placeholders}} in text (for SVG template export).
 *  `opts` may carry a preset name and/or option overrides (see
 *  js/doc-options.js); the project's stored preset/docOptions apply
 *  otherwise, defaulting to the `strict` preset. Returns
 *  { doc, measured, warnings, overflowed, options }.
 *
 *  Pagination: with pagination 'auto', an element that does not fit in the
 *  remaining space moves to a fresh page; a text block that starts on a
 *  page but runs past its bottom is split at a line boundary and continues
 *  on the next page; a table is split between rows (header repeated). A
 *  single unbreakable element taller than a page is governed by
 *  onOverflow even with pagination on. With pagination 'off', any content
 *  past the page bottom is governed by onOverflow: 'error' throws a
 *  FolioDocError, 'warn' renders what fits and marks the document
 *  overflowed, 'clip' renders it (the old behaviour, now explicit).
 *
 *  Validation: in 'strict' mode a {{placeholder}} bound in a text element
 *  whose value is missing, null, or NaN throws a FolioDocError, as does a
 *  grade-code value that is not a letter grade (A–F with optional +/−);
 *  'lenient' coerces those to '' with a warning and continues. A null
 *  bound only to an image (logo/photo/signature) is intentional — "no
 *  image" — and never throws.
 *  Missing fonts: with missingFont 'error', a text/table font that is not
 *  registered throws; with 'warn' it falls back to Poppins with a
 *  warning. (When no fonts are registered at all — e.g. a bare Node run
 *  before initFonts — the check is skipped: absence of evidence is not
 *  evidence of a missing font.) */
export function buildDoc(P, data, opts = {}) {
  validateProjectShape(P);
  const options = resolveDocOptions(P, opts);
  const warnings = [];
  let overflowed = false;
  const cleanData = validateBoundData(P, data || {}, options, warnings);
  const doc = newDoc({ size: [P.width, P.height], margin: 0, title: P.name, ...options });
  const measured = {};
  const H = P.height;
  const scratch = newDoc({ size: [P.width, P.height], margin: 0 });
  let scratchPage = null;
  const scratchMeasure = () => { if (!scratchPage) scratchPage = scratch.addPage(); return scratchPage; };

  const handleOverflow = (what, detail) => {
    if (options.onOverflow === 'error') throw new FolioDocError('overflow', `${what} exceeds the page (${detail}) with pagination ${options.pagination === 'off' ? 'off' : 'on'} and onOverflow 'error' — switch to the lenient/draft preset, enable auto-pagination, or shrink the content`);
    overflowed = true;
    if (options.onOverflow === 'warn') warnings.push(`${what} exceeds the page (${detail}); rendered what fits`);
    // 'clip': silent, the old behaviour.
  };
  const effectiveFont = (family) => {
    if (!family) return family;
    let fams = [];
    try { fams = registry.families(); } catch { fams = []; }
    if (!fams.length) return family; // cannot verify — see doc comment above
    if (fams.includes(family)) return family;
    if (options.missingFont === 'error') throw new FolioDocError('missing-font', `Font "${family}" is not registered (missingFont 'error') — register it with addCustomFont, or use the lenient preset to fall back to Poppins`);
    warnings.push(`Font "${family}" is not registered; fell back to Poppins`);
    return 'Poppins';
  };
  const withFont = (e) => {
    if (e.type === 'text') {
      const f = effectiveFont(e.text.font);
      return f === e.text.font ? e : { ...e, text: { ...e.text, font: f } };
    }
    if (e.type === 'table') {
      const f = effectiveFont(e.font);
      return f === e.font ? e : { ...e, font: f };
    }
    return e;
  };
  // Estimated rendered height of an element (text/table measured on a
  // scratch page; everything else is its box height). Falls back to a
  // typographic estimate when the engine cannot measure (no fonts loaded).
  const estimateHeight = (e, d) => {
    if (e.type === 'text' && e.autoH) {
      try {
        const t = e.text, content = bindText(t.content, d);
        const r = scratchMeasure().measureText(content, { width: Math.max(8, e.w), font: t.font, size: t.size, weight: t.weight, italic: t.italic, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing });
        if (r && Number.isFinite(r.height)) return r.height;
      } catch { /* fall through to the estimate */ }
      const lh = (e.text.size || 14) * (e.text.lineHeight || 1.3);
      const charsPerLine = Math.max(1, Math.floor(e.w / ((e.text.size || 14) * 0.55)));
      const lines = Math.max(1, Math.ceil(String(bindText(e.text.content, d) || ' ').length / charsPerLine));
      return lines * lh;
    }
    if (e.type === 'table') {
      const rows = e.rowsKey ? (getPath(d, e.rowsKey) || []) : e.rows;
      return estimateTableHeight(e, Array.isArray(rows) ? rows : []);
    }
    return e.type === 'line' ? 0 : e.h;
  };
  const estimateTableHeight = (e, rows) => {
    const pad = (e.padding || 0) * 2 + 3;
    const cellH = (text) => {
      try {
        const r = scratchMeasure().measureText(String(text ?? ''), { width: 120, font: e.font, size: e.fontSize || 11 });
        return Number.isFinite(r.height) ? r.height : (e.fontSize || 11) * 1.3;
      } catch { return (e.fontSize || 11) * 1.3; }
    };
    let h = 0;
    const headerH = Math.max(...e.columns.map(c => cellH(c.title))) + pad;
    h += headerH;
    for (const row of rows) h += Math.max(...e.columns.map(c => cellH(row[c.key]))) + pad;
    return h;
  };
  // Greedy word-wrap of `content` into lines no wider than `width`,
  // measured with the scratch page; returns the line strings.
  const wrapLines = (content, e) => {
    const t = e.text;
    const measureW = (s) => {
      try {
        // Measure unwrapped (a huge wrap width): measuring at the box
        // width would return the wrapped width and pack every word onto
        // one "line".
        const r = scratchMeasure().measureText(s, { width: 100000, font: t.font, size: t.size, weight: t.weight, italic: t.italic, letterSpacing: t.letterSpacing });
        return Number.isFinite(r.width) ? r.width : s.length * (t.size || 14) * 0.55;
      } catch { return s.length * (t.size || 14) * 0.55; }
    };
    const lines = [];
    for (const para of String(content).split('\n')) {
      let cur = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const cand = cur ? cur + ' ' + word : word;
        if (measureW(cand) <= e.w || !cur) cur = cand;
        else { lines.push(cur); cur = word; }
      }
      lines.push(cur);
    }
    return lines.length ? lines : [''];
  };

  for (const pg of P.pages) {
    let p = doc.addPage();
    if (pg.background) p.background(paintOf(p, pg.background));
    let offset = 0; // page-height multiples already consumed by continuation pages for this project page
    for (const orig of pg.elements) {
      if (orig.hidden) continue;
      const e0 = withFont(orig);
      const dataFor = cleanData;
      const estH = estimateHeight(e0, dataFor);
      let e = e0;
      let y = e.y; // position on the current doc page (already offset-adjusted below)
      // Move the element onto a fresh page while it starts past the bottom.
      while (y - offset >= H) {
        p = doc.addPage();
        if (pg.background) p.background(paintOf(p, pg.background));
        offset += H;
      }
      const bottom = (y - offset) + estH;
      if (bottom <= H || estH <= 0) {
        const drawn = { ...e, y: y - offset };
        measured[e.id] = drawElement(p, drawn, dataFor, opts.raw);
        continue;
      }
      // It overflows the current page.
      if (options.pagination === 'auto') {
        if (e.type === 'text' && e.autoH) {
          // Split the text at a line boundary: as many lines as fit here,
          // the rest on fresh page(s).
          const content = bindText(e.text.content, dataFor);
          const lh = (e.text.size || 14) * (e.text.lineHeight || 1.3);
          const lines = wrapLines(content, e);
          const fits = Math.max(0, Math.floor((H - (y - offset)) / lh));
          if (fits >= 1 && fits < lines.length) {
            const first = { ...e, y: y - offset, text: { ...e.text, content: lines.slice(0, fits).join('\n') } };
            measured[e.id] = drawElement(p, first, dataFor, opts.raw);
            let rest = lines.slice(fits);
            while (rest.length) {
              p = doc.addPage();
              if (pg.background) p.background(paintOf(p, pg.background));
              offset += H;
              const perPage = Math.max(1, Math.floor(H / lh));
              const chunk = rest.slice(0, perPage);
              rest = rest.slice(perPage);
              const cont = { ...e, y: 0, text: { ...e.text, content: chunk.join('\n') } };
              const m = drawElement(p, cont, dataFor, opts.raw);
              measured[e.id] = { w: m.w, h: (measured[e.id]?.h || 0) + m.h };
            }
            continue;
          }
          // Fewer than one line fits: move the whole block to a fresh page.
          p = doc.addPage();
          if (pg.background) p.background(paintOf(p, pg.background));
          offset += H;
          if (estH > H) { handleOverflow(`Text "${String(e.text.content).slice(0, 40)}"`, `needs ${Math.round(estH)}px on a ${Math.round(H)}px page`); }
          const drawn = { ...e, y: 0 };
          measured[e.id] = drawElement(p, drawn, dataFor, opts.raw);
          continue;
        }
        if (e.type === 'table') {
          const allRows = e.rowsKey ? (getPath(dataFor, e.rowsKey) || []) : e.rows;
          const rows = Array.isArray(allRows) ? allRows : [];
          const pad = (e.padding || 0) * 2 + 3;
          const rowH = (row) => {
            let h = 0;
            for (const c of e.columns) {
              try {
                const r = scratchMeasure().measureText(String(row[c.key] ?? ''), { width: 120, font: e.font, size: e.fontSize || 11 });
                h = Math.max(h, Number.isFinite(r.height) ? r.height : (e.fontSize || 11) * 1.3);
              } catch { h = Math.max(h, (e.fontSize || 11) * 1.3); }
            }
            return h + pad;
          };
          const headerH = estimateTableHeight({ ...e, rows: [] }, []);
          let remaining = H - (y - offset) - headerH;
          let idx = 0;
          let firstChunk = true;
          let totalH = 0;
          while (idx < rows.length) {
            const chunk = [];
            while (idx < rows.length && rowH(rows[idx]) <= remaining) { chunk.push(rows[idx]); remaining -= rowH(rows[idx]); idx++; }
            if (!chunk.length) {
              if (firstChunk) { // not even one row fits here — move on
                p = doc.addPage();
                if (pg.background) p.background(paintOf(p, pg.background));
                offset += H;
                remaining = H - headerH;
                firstChunk = false;
                continue;
              }
              p = doc.addPage();
              if (pg.background) p.background(paintOf(p, pg.background));
              offset += H;
              remaining = H - headerH;
              continue;
            }
            const part = { ...e, y: firstChunk ? y - offset : 0, rows: chunk, rowsKey: '' };
            const m = drawElement(p, part, dataFor, opts.raw);
            totalH += m.h;
            firstChunk = false;
            if (idx < rows.length) {
              p = doc.addPage();
              if (pg.background) p.background(paintOf(p, pg.background));
              offset += H;
              remaining = H - headerH;
            }
          }
          if (!rows.length) { const m = drawElement(p, { ...e, y: y - offset }, dataFor, opts.raw); totalH = m.h; }
          measured[e.id] = { w: e.w, h: totalH };
          continue;
        }
        // Any other element: move it whole to a fresh page.
        p = doc.addPage();
        if (pg.background) p.background(paintOf(p, pg.background));
        offset += H;
        if (estH > H) handleOverflow(`${e.type} "${e.name || e.id}"`, `needs ${Math.round(estH)}px on a ${Math.round(H)}px page`);
        const drawn = { ...e, y: y - offset };
        measured[e.id] = drawElement(p, drawn, dataFor, opts.raw);
        continue;
      }
      // pagination 'off': governed by onOverflow.
      handleOverflow(`${e.type} "${e.name || e.id}"`, `bottom ${Math.round(bottom)}px on a ${Math.round(H)}px page`);
      const drawn = { ...e, y: y - offset };
      measured[e.id] = drawElement(p, drawn, dataFor, opts.raw);
    }
  }
  return { doc, measured, warnings, overflowed, options };
}

/** Validate the data values a project's text elements actually bind to.
 *  Returns the (possibly coerced, in lenient mode) data object. In strict
 *  mode a missing/null/NaN bound value — or a grade code that is not a
 *  letter grade — throws a FolioDocError naming the field. */
function validateBoundData(P, data, options, warnings) {
  const textPaths = new Set(), imagePaths = new Set();
  const collect = (str, into) => {
    if (typeof str !== 'string') return;
    for (const m of str.matchAll(/\{\{\s*([^}|]+?)\s*(?:\|[^}]*)?\}\}/g)) into.add(m[1].trim());
  };
  for (const pg of P.pages) for (const e of pg.elements || []) {
    if (e.type === 'text') collect(e.text?.content, textPaths);
    if (e.type === 'image' && typeof e.src === 'string') collect(e.src, imagePaths);
    if (e.type === 'table' && e.rowsKey) textPaths.add(e.rowsKey);
  }
  const clean = clone(data);
  const setPath = (obj, path, value) => {
    const segs = [...path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)].map(m => m[1] ?? m[2]);
    let cur = obj;
    for (let i = 0; i < segs.length - 1; i++) { if (cur[segs[i]] == null) return; cur = cur[segs[i]]; }
    if (cur) cur[segs[segs.length - 1]] = value;
  };
  for (const path of textPaths) {
    const v = getPath(clean, path);
    const bad = v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));
    const gradeBad = typeof v === 'string' && /grade/i.test(path.split('.').pop()) && !/^[A-F][+-]?$/.test(v.trim());
    if (bad || gradeBad) {
      const what = bad
        ? `Data field "{{${path}}}" is ${v === undefined ? 'missing' : v === null ? 'null' : 'NaN'}`
        : `Grade code "{{${path}}}" is "${v}" (expected a letter grade A–F)`;
      if (options.validation === 'strict') throw new FolioDocError('validation', `${what} (validation 'strict') — fix the data, or use the lenient preset`);
      warnings.push(`${what}; coerced to ""`);
      setPath(clean, path, '');
    }
  }
  return clean;
}
export { clone };

