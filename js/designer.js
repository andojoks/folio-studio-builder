// Designer mode: a visual editor on top of the Folio engine. The canvas shows Folio's own render;
// a transparent SVG overlay provides selection, handles, guides and inline text editing.
import { h, clear, section, tabs, btn, row, selectInput, toast, download, pickFile, debounce, clone, toHex6 } from './ui.js';
import { registry, addCustomFont, fontFamilies, fontWeights } from './engine.js';
import { buildDoc, newElement, newPage, newProject, PAGE_PRESETS, solid, polyPoints } from './model.js';
import { toTemplateModule, toSvgTemplates } from './codegen.js';
import { STARTERS } from './starters.js';
import { exportPanel } from './exports.js';
import { toBase64, fromBase64 } from '@andojoks/folio-studio-js';

const SVGNS = 'http://www.w3.org/2000/svg';
const ACCENT = '#4f46e5', GUIDE = '#ec4899';
const round = (n, d = 2) => +(+n).toFixed(d);
const rad = (d) => d * Math.PI / 180;

// ---- state (persists while switching modes) -----------------------------------------------------------
let P = null, pageIdx = 0, sel = [], doc = null, measured = {}, snapOn = true, clip = null;
let hist = { stack: [], idx: -1 }, session = null, guides = [], marquee = null, ctxRef = null;
let tab = 'design', fields = [], dom = {}, raf = 0, editing = null;

const cur = () => P.pages[pageIdx];
const byId = (id) => cur().elements.find(e => e.id === id);
const selEls = () => sel.map(byId).filter(Boolean);
const boundsOf = (e) => ({ x: e.x, y: e.y, w: e.w, h: e.type === 'line' ? 0 : (measured[e.id]?.h ?? e.h) });
const centerOf = (e) => { const b = boundsOf(e); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };

// ---- persistence ----------------------------------------------------------------------------------------
const snapshot = () => JSON.stringify({ name: P.name, width: P.width, height: P.height, pages: P.pages, data: P.data });
const autosave = debounce(() => { try { localStorage.setItem('folio-studio-project', JSON.stringify({ ...JSON.parse(snapshot()), fonts: P.fonts })); } catch { /* quota */ } }, 600);
function ensureFonts(p) {
  for (const f of p.fonts || []) if (!registry.families().includes(f.family)) { try { addCustomFont(f.family, fromBase64(f.b64)); } catch (e) { console.warn('font', f.family, e); } }
}
function loadProject(p) {
  P = { fonts: [], data: {}, ...p }; ensureFonts(P); pageIdx = 0; sel = [];
  hist = { stack: [], idx: -1 }; commit(true);
}

// ---- history ----------------------------------------------------------------------------------------------
function commit(initial = false) {
  const s = snapshot();
  if (hist.stack[hist.idx] === s) return;
  hist.stack.length = hist.idx + 1; hist.stack.push(s);
  if (hist.stack.length > 80) hist.stack.shift();
  hist.idx = hist.stack.length - 1;
  updateUndo(); if (!initial) autosave(); else autosave();
}
function restore(s) {
  const o = JSON.parse(s);
  P.name = o.name; P.width = o.width; P.height = o.height; P.pages = o.pages; P.data = o.data;
  pageIdx = Math.min(pageIdx, P.pages.length - 1); sel = sel.filter(id => byId(id));
  fullRefresh(); autosave();
}
const undo = () => { if (hist.idx > 0) { hist.idx--; restore(hist.stack[hist.idx]); updateUndo(); } };
const redo = () => { if (hist.idx < hist.stack.length - 1) { hist.idx++; restore(hist.stack[hist.idx]); updateUndo(); } };
function updateUndo() { if (dom.undo) { dom.undo.disabled = hist.idx <= 0; dom.redo.disabled = hist.idx >= hist.stack.length - 1; } }

// ---- rendering -------------------------------------------------------------------------------------------------
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderNow(); }); }
function renderNow() {
  const { stage } = ctxRef;
  try {
    const r = buildDoc(P, P.data); doc = r.doc; measured = r.measured;
    stage.show(doc, { page: pageIdx }); stage.clearError();
    stage.ensureOverlay(); drawOverlay(); drawLayers(); syncFields();
    ctxRef.status(`${P.name} · page ${pageIdx + 1}/${P.pages.length} · ${P.width.toFixed(0)}×${P.height.toFixed(0)} px · ${cur().elements.length} objects`);
  } catch (e) { stage.error(e); }
}
function fullRefresh() { buildInspector(); drawLeftParts(); renderNow(); updateUndo(); }
function setSel(ids) { sel = ids; buildInspector(); drawLayers(); drawOverlay(); }

// ---- overlay ------------------------------------------------------------------------------------------------------
const S = (tag, attrs, parent) => { const el = document.createElementNS(SVGNS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); parent?.append(el); return el; };
function handleSpec(e) {
  if (e.type === 'text' || e.type === 'line') return ['w', 'e'];
  return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
}
const HPOS = { nw: [0, 0], n: [.5, 0], ne: [1, 0], e: [1, .5], se: [1, 1], s: [.5, 1], sw: [0, 1], w: [0, .5] };
const HCUR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', rot: 'grab' };

function drawOverlay() {
  const o = ctxRef.stage.ensureOverlay(); clear(o);
  const z = ctxRef.stage.zoom, k = 1 / z;
  for (const id of sel) {
    const e = byId(id); if (!e) continue;
    const b = boundsOf(e), c = centerOf(e);
    const g = S('g', { transform: e.rotate ? `rotate(${e.rotate} ${c.x} ${c.y})` : '' }, o);
    g.style.pointerEvents = 'none';
    if (e.type === 'line') S('line', { x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y, stroke: ACCENT, 'stroke-width': 1.2 * k, 'stroke-dasharray': `${4 * k} ${3 * k}` }, g);
    else S('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: ACCENT, 'stroke-width': 1.3 * k, 'stroke-dasharray': sel.length > 1 ? `${4 * k} ${3 * k}` : '' }, g);
    if (sel.length === 1 && !e.locked) {
      const hg = S('g', { transform: e.rotate ? `rotate(${e.rotate} ${c.x} ${c.y})` : '' }, o);
      const sz = 9 * k;
      for (const hn of handleSpec(e)) {
        const [px, py] = HPOS[hn];
        S('rect', { x: b.x + b.w * px - sz / 2, y: b.y + b.h * py - sz / 2, width: sz, height: sz, rx: 1.5 * k, fill: '#fff', stroke: ACCENT, 'stroke-width': 1.4 * k, 'data-h': hn, style: `cursor:${HCUR[hn]}` }, hg);
      }
      const ry = b.y - 26 * k;
      S('line', { x1: b.x + b.w / 2, y1: b.y, x2: b.x + b.w / 2, y2: ry, stroke: ACCENT, 'stroke-width': 1.2 * k, style: 'pointer-events:none' }, hg);
      S('circle', { cx: b.x + b.w / 2, cy: ry, r: 5.5 * k, fill: '#fff', stroke: ACCENT, 'stroke-width': 1.4 * k, 'data-h': 'rot', style: 'cursor:grab' }, hg);
    }
  }
  if (sel.length > 1) {
    const bb = groupBox(selEls());
    S('rect', { x: bb.x0, y: bb.y0, width: bb.x1 - bb.x0, height: bb.y1 - bb.y0, fill: 'none', stroke: ACCENT, 'stroke-width': 1 * k, style: 'pointer-events:none' }, o);
  }
  for (const gd of guides) {
    if (gd.x !== undefined) S('line', { x1: gd.x, y1: 0, x2: gd.x, y2: P.height, stroke: GUIDE, 'stroke-width': k, style: 'pointer-events:none' }, o);
    else S('line', { x1: 0, y1: gd.y, x2: P.width, y2: gd.y, stroke: GUIDE, 'stroke-width': k, style: 'pointer-events:none' }, o);
  }
  if (marquee) S('rect', { x: Math.min(marquee.a.x, marquee.b.x), y: Math.min(marquee.a.y, marquee.b.y), width: Math.abs(marquee.a.x - marquee.b.x), height: Math.abs(marquee.a.y - marquee.b.y), fill: 'rgba(79,70,229,.08)', stroke: ACCENT, 'stroke-width': k, style: 'pointer-events:none' }, o);
  o.onpointerdown = onDown; o.onpointermove = onMove; o.onpointerup = onUp; o.onpointercancel = onUp; o.ondblclick = onDbl;
}
function groupBox(els) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const e of els) { const b = boundsOf(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return { x0, y0, x1, y1 };
}
function hitTest(pt) {
  const els = cur().elements, pad = 5 / ctxRef.stage.zoom;
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i]; if (e.hidden || e.locked) continue;
    const b = boundsOf(e), c = centerOf(e), a = rad(-e.rotate || 0);
    const dx = pt.x - c.x, dy = pt.y - c.y, lx = c.x + dx * Math.cos(a) - dy * Math.sin(a), ly = c.y + dx * Math.sin(a) + dy * Math.cos(a);
    const p2 = e.type === 'line' ? Math.max(pad, (e.stroke?.width || 1) / 2 + pad) : 0;
    if (!(lx >= b.x - p2 && lx <= b.x + b.w + p2 && ly >= b.y - p2 && ly <= b.y + b.h + p2)) continue;
    if (!e.fill && (e.type === 'rect' || e.type === 'ellipse' || e.type === 'polygon')) {   // unfilled shapes are only hit on their outline
      const band = Math.max(pad, (e.stroke?.width || 0) / 2 + pad);
      if (e.type === 'ellipse') { const r = Math.hypot((lx - b.x - b.w / 2) / (b.w / 2), (ly - b.y - b.h / 2) / (b.h / 2)); if (Math.abs(r - 1) > band * 2 / Math.min(b.w, b.h)) continue; }
      else if (lx > b.x + band && lx < b.x + b.w - band && ly > b.y + band && ly < b.y + b.h - band) continue;
    }
    return e;
  }
  return null;
}

// ---- pointer interactions --------------------------------------------------------------------------------------------------
function snapMove(box, dx, dy) {
  guides = [];
  if (!snapOn) return [dx, dy];
  const t = 6 / ctxRef.stage.zoom;
  const tx = [0, P.width / 2, P.width], ty = [0, P.height / 2, P.height];
  for (const e of cur().elements) {
    if (sel.includes(e.id) || e.hidden) continue;
    const b = boundsOf(e); tx.push(b.x, b.x + b.w / 2, b.x + b.w); ty.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  const axis = (vals, targets) => {
    let best = null;
    for (const v of vals) for (const tg of targets) { const d = tg - v; if (Math.abs(d) < t && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: tg }; }
    return best;
  };
  const bx = axis([box.x0 + dx, (box.x0 + box.x1) / 2 + dx, box.x1 + dx], tx), by = axis([box.y0 + dy, (box.y0 + box.y1) / 2 + dy, box.y1 + dy], ty);
  if (bx) { dx += bx.d; guides.push({ x: bx.at }); }
  if (by) { dy += by.d; guides.push({ y: by.at }); }
  return [dx, dy];
}
function onDown(ev) {
  if (editing || ev.button !== 0) return;
  const o = ev.currentTarget; o.setPointerCapture(ev.pointerId);
  const pt = ctxRef.stage.toPage(ev), hn = ev.target.dataset?.h;
  if (hn) {
    const e = selEls()[0]; if (!e) return;
    const c = centerOf(e), b = boundsOf(e);
    session = { kind: hn === 'rot' ? 'rotate' : 'resize', h: hn, e, start: pt, orig: { x: e.x, y: e.y, w: e.w, h: b.h, rotate: e.rotate || 0 }, c, moved: false };
    return;
  }
  const hit = hitTest(pt);
  if (hit) {
    if (ev.shiftKey) setSel(sel.includes(hit.id) ? sel.filter(i => i !== hit.id) : [...sel, hit.id]);
    else if (!sel.includes(hit.id)) setSel([hit.id]);
    session = { kind: 'move', start: pt, items: selEls().filter(e => !e.locked).map(e => ({ e, x: e.x, y: e.y })), moved: false };
    session.box = groupBox(session.items.map(i => i.e));
  } else {
    if (!ev.shiftKey) setSel([]);
    marquee = { a: pt, b: pt }; session = { kind: 'marquee', moved: false };
  }
}
function onMove(ev) {
  const pt = ctxRef.stage.toPage(ev), o = ev.currentTarget;
  if (!session) { const hn = ev.target.dataset?.h; o.style.cursor = hn ? HCUR[hn] : (hitTest(pt) ? 'move' : 'default'); return; }
  session.moved = true;
  if (session.kind === 'move') {
    let dx = pt.x - session.start.x, dy = pt.y - session.start.y;
    if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    [dx, dy] = ev.altKey ? [dx, dy] : snapMove(session.box, dx, dy);
    for (const i of session.items) { i.e.x = round(i.x + dx); i.e.y = round(i.y + dy); }
  } else if (session.kind === 'rotate') {
    const { c } = session; let a = Math.atan2(pt.y - c.y, pt.x - c.x) * 180 / Math.PI + 90;
    if (ev.shiftKey) a = Math.round(a / 15) * 15;
    session.e.rotate = round(((a % 360) + 360) % 360 > 180 ? ((a % 360) + 360) % 360 - 360 : ((a % 360) + 360) % 360, 1);
  } else if (session.kind === 'resize') doResize(pt, ev.shiftKey);
  else if (session.kind === 'marquee') { marquee.b = pt; }
  schedule();
}
function doResize(pt, keepAspect) {
  const { e, orig, h: hn } = session, th = rad(orig.rotate);
  const ox = orig.x + orig.w / 2, oy = orig.y + orig.h / 2;
  const hx = hn.includes('e') ? 1 : hn.includes('w') ? -1 : 0, hy = hn.includes('s') ? 1 : hn.includes('n') ? -1 : 0;
  const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const [ax, ay] = rot(-hx * orig.w / 2, -hy * orig.h / 2, th);            // anchor (opposite handle) in world
  const A = { x: ox + ax, y: oy + ay };
  const [lx, ly] = rot(pt.x - A.x, pt.y - A.y, -th);                         // pointer in local axes from anchor
  let w = hx ? Math.max(8, hx * lx) : orig.w, h = hy ? Math.max(8, hy * ly) : orig.h;
  if (keepAspect && hx && hy) { const s = Math.max(w / orig.w, h / orig.h); w = orig.w * s; h = orig.h * s; }
  if (e.type === 'text') h = orig.h;
  const [cx2, cy2] = rot(hx * w / 2, hy * h / 2, th);
  const nc = { x: A.x + cx2, y: A.y + cy2 };
  e.w = round(w); if (e.type !== 'text') e.h = e.type === 'line' ? 0 : round(h);
  e.x = round(nc.x - w / 2); e.y = round(nc.y - (e.type === 'text' ? orig.h : h) / 2);
}
function onUp(ev) {
  if (!session) return;
  const s = session; session = null; guides = [];
  if (s.kind === 'marquee' && marquee) {
    const a = marquee.a, b = marquee.b, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    marquee = null;
    if (s.moved) {
      const ids = cur().elements.filter(e => !e.hidden && !e.locked).filter(e => { const bb = boundsOf(e); return bb.x < x1 && bb.x + bb.w > x0 && bb.y <= y1 && bb.y + bb.h >= y0; }).map(e => e.id);
      setSel(ids);
    } else drawOverlay();
    return;
  }
  if (s.moved) { commit(); syncFields(); }
  drawOverlay();
  void ev;
}
function onDbl(ev) {
  const pt = ctxRef.stage.toPage(ev), hit = hitTest(pt);
  if (!hit) return;
  if (hit.type === 'text') startTextEdit(hit);
  else if (hit.type === 'image') replaceImage(hit);
}
function startTextEdit(e) {
  const { stage } = ctxRef; setSel([e.id]);
  const z = stage.zoom, t = e.text, b = boundsOf(e);
  const ta = h('textarea', { value: t.content, style: { position: 'absolute', left: e.x * z + 'px', top: e.y * z + 'px', width: e.w * z + 'px', minHeight: Math.max(b.h * z, 30) + 'px',
    fontFamily: `'${t.font}'`, fontSize: t.size * z + 'px', lineHeight: t.lineHeight, textAlign: t.align === 'justify' ? 'left' : t.align, color: '#111', background: 'rgba(255,255,255,.88)', border: '1.5px solid ' + ACCENT, borderRadius: '2px', padding: '0', margin: '0',
    zIndex: 6, resize: 'none', overflow: 'hidden', transformOrigin: 'center', transform: e.rotate ? `rotate(${e.rotate}deg)` : '', boxShadow: '0 0 0 3px rgba(79,70,229,.18)' } });
  editing = ta; stage.paper.append(ta); ta.focus(); ta.select();
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.oninput = () => { t.content = ta.value; fit(); schedule(); };
  const done = (cancel) => { if (!editing) return; if (cancel) t.content = before; editing = null; ta.remove(); commit(); fullRefresh(); };
  const before = t.content;
  ta.onblur = () => done(false);
  ta.onkeydown = (k) => { if (k.key === 'Escape') { k.preventDefault(); done(true); } k.stopPropagation(); };
  fit();
}

// ---- mutations ------------------------------------------------------------------------------------------------------------------
function addEl(type, over = {}) {
  const e = newElement(type, over);
  e.x = round((P.width - e.w) / 2); e.y = round((P.height - Math.max(e.h, 40)) / 2);
  cur().elements.push(e); commit(); setSel([e.id]); drawLeftParts(); schedule(); return e;
}
async function addImageEl() {
  const r = await pickFile('image/png,image/jpeg'); if (!r) return;
  const img = new Image(); img.src = r.data; await img.decode();
  const s = Math.min(1, 420 / img.width, 420 / img.height);
  addEl('image', { src: r.data, w: round(img.width * s), h: round(img.height * s), name: r.file.name.replace(/\.[^.]+$/, '') });
}
async function replaceImage(e) {
  const r = await pickFile('image/png,image/jpeg'); if (!r) return;
  e.src = r.data; commit(); schedule(); buildInspector();
}
function dropImage(file) {
  const rd = new FileReader();
  rd.onload = async () => { const img = new Image(); img.src = rd.result; await img.decode(); const s = Math.min(1, 420 / img.width, 420 / img.height); addEl('image', { src: rd.result, w: round(img.width * s), h: round(img.height * s), name: file.name.replace(/\.[^.]+$/, '') }); };
  rd.readAsDataURL(file);
}
function del() { if (!sel.length) return; cur().elements = cur().elements.filter(e => !sel.includes(e.id)); sel = []; commit(); fullRefresh(); }
function dup() {
  const copies = selEls().map(e => { const c = clone(e); c.id = Math.random().toString(36).slice(2, 9); c.x += 16; c.y += 16; c.name += ' copy'; return c; });
  cur().elements.push(...copies); commit(); setSel(copies.map(c => c.id)); drawLeftParts(); schedule();
}
function order(kind) {
  const els = cur().elements, ids = sel;
  const picked = els.filter(e => ids.includes(e.id)), rest = els.filter(e => !ids.includes(e.id));
  if (kind === 'front') cur().elements = [...rest, ...picked];
  else if (kind === 'back') cur().elements = [...picked, ...rest];
  else {
    const idx = els.findIndex(e => ids.includes(e.id)), last = els.length - 1 - [...els].reverse().findIndex(e => ids.includes(e.id));
    if (kind === 'up' && last < els.length - 1) { const [n] = els.splice(last + 1, 1); els.splice(idx, 0, n); }
    if (kind === 'down' && idx > 0) { const [n] = els.splice(idx - 1, 1); els.splice(last, 0, n); }
  }
  commit(); drawLayers(); schedule();
}
function align(how) {
  const els = selEls(); if (!els.length) return;
  const box = els.length > 1 ? groupBox(els) : { x0: 0, y0: 0, x1: P.width, y1: P.height };
  const gb = groupBox(els);
  for (const e of els) {
    const b = boundsOf(e);
    if (how === 'left') e.x = round(box.x0 + (els.length > 1 ? 0 : 0) + (e.x - b.x));
    if (how === 'hcenter') e.x = round((box.x0 + box.x1) / 2 - b.w / 2);
    if (how === 'right') e.x = round(box.x1 - b.w);
    if (how === 'top') e.y = round(box.y0);
    if (how === 'vcenter') e.y = round((box.y0 + box.y1) / 2 - b.h / 2);
    if (how === 'bottom') e.y = round(box.y1 - b.h);
  }
  void gb; commit(); schedule();
}
function copySel() { clip = clone(selEls()); toast(`Copied ${clip.length} object(s)`); }
function pasteSel() {
  if (!clip?.length) return;
  const copies = clone(clip).map(c => { c.id = Math.random().toString(36).slice(2, 9); c.x += 20; c.y += 20; return c; });
  clip = clone(copies); cur().elements.push(...copies); commit(); setSel(copies.map(c => c.id)); drawLeftParts(); schedule();
}

// ---- inspector helpers ------------------------------------------------------------------------------------------------------------
const live = (el, get) => { fields.push([el, get]); return el; };
function syncFields() {
  for (const [el, get] of fields) {
    if (document.activeElement === el || !el.isConnected) continue;
    const v = get();
    if (el.type === 'checkbox') el.checked = !!v; else if (el.value !== String(v)) el.value = v;
  }
}
const nf = (get, set, a = {}) => {
  const el = h('input', { type: 'number', step: a.step ?? 1, min: a.min, max: a.max, value: round(get()) });
  el.addEventListener('input', () => { if (el.value !== '') { set(parseFloat(el.value)); schedule(); } });
  el.addEventListener('change', () => commit());
  return live(el, () => round(get()));
};
const tf = (get, set, a = {}) => {
  const el = a.area ? h('textarea', { rows: a.rows || 3, value: get() }) : h('input', { type: 'text', value: get(), placeholder: a.placeholder });
  el.addEventListener('input', () => { set(el.value); schedule(); }); el.addEventListener('change', () => commit());
  return live(el, get);
};
const cf = (get, set) => {
  const el = h('input', { type: 'color', value: toHex6(get()) });
  el.addEventListener('input', () => { set(el.value); schedule(); }); el.addEventListener('change', () => commit());
  return live(el, () => toHex6(get()));
};
const sf = (get, opts, set) => { const el = selectInput(get(), opts, (v) => { set(v); commit(); schedule(); }); return live(el, get); };
const cb = (get, set) => { const el = h('input', { type: 'checkbox', checked: get() }); el.addEventListener('change', () => { set(el.checked); commit(); schedule(); }); return live(el, get); };
const rf = (get, set, a) => {
  const el = h('input', { type: 'range', min: a.min, max: a.max, step: a.step, value: get() });
  el.addEventListener('input', () => { set(parseFloat(el.value)); schedule(); }); el.addEventListener('change', () => commit());
  return live(el, get);
};

function gradCss(pt) { const st = pt.stops.map(s => `${s.c} ${Math.round(s.o * 100)}%`).join(','); return pt.type === 'linear' ? `linear-gradient(90deg,${st})` : `linear-gradient(90deg,${st})`; }
function paintEditor(label, get, set, { none = true } = {}) {
  const wrap = h('div', { class: 'paint' });
  const draw = () => {
    clear(wrap); const pt = get(), type = pt ? pt.type : 'none';
    const change = (v) => {
      if (v === 'none') set(null);
      else if (v === 'solid') set(solid(pt?.type === 'solid' ? pt.color : pt?.stops?.[0]?.c ?? '#4f46e5'));
      else { const a = pt?.type === 'solid' ? pt.color : pt?.stops?.[0]?.c ?? '#4f46e5', b = pt?.stops?.[1]?.c ?? '#a855f7'; set({ type: v, angle: pt?.angle ?? 135, stops: pt?.stops ?? [{ o: 0, c: a, a: 1 }, { o: 1, c: b, a: 1 }] }); }
      commit(); draw(); schedule();
    };
    wrap.append(row(label, selectInput(type, [...(none ? [['none', 'None']] : []), ['solid', 'Solid colour'], ['linear', 'Linear gradient'], ['radial', 'Radial gradient']], change)));
    if (type === 'solid') wrap.append(row('Colour', cf(() => get()?.color ?? '#000000', (v) => { get().color = v; })));
    if (type === 'linear' || type === 'radial') {
      wrap.append(h('div', { class: 'swatch-prev', style: { background: gradCss(pt) } }));
      if (type === 'linear') wrap.append(row('Angle', rf(() => get().angle ?? 180, (v) => { get().angle = v; }, { min: 0, max: 360, step: 1 })));
      pt.stops.forEach((s, i) => {
        wrap.append(h('div', { class: 'stop' },
          cf(() => s.c, (v) => { s.c = v; }),
          rf(() => s.o, (v) => { s.o = v; get().stops.sort((x, y) => x.o - y.o); }, { min: 0, max: 1, step: 0.01 }),
          nf(() => s.a ?? 1, (v) => { s.a = Math.max(0, Math.min(1, v)); }, { step: 0.1, min: 0, max: 1 }),
          pt.stops.length > 2 ? btn('✕', () => { pt.stops.splice(i, 1); commit(); draw(); schedule(); }, 'sm icon') : h('span')));
      });
      wrap.append(h('div', { class: 'btns' }, btn('+ Stop', () => { pt.stops.push({ o: 0.5, c: pt.stops[pt.stops.length - 1].c, a: 1 }); pt.stops.sort((x, y) => x.o - y.o); commit(); draw(); schedule(); }, 'sm'),
        h('span', { class: 'hint', style: { margin: 0 } }, 'colour · position · opacity')));
    }
  };
  draw();
  return wrap;
}
const strokeEditor = (e) => {
  const w = h('div', { class: 'paint' });
  const draw = () => {
    clear(w);
    w.append(row('Stroke', selectInput(e.stroke ? 'on' : 'off', [['off', 'None'], ['on', 'Line']], (v) => { e.stroke = v === 'on' ? { color: '#111827', width: 2, dash: '' } : null; commit(); draw(); schedule(); })));
    if (e.stroke) {
      w.append(row('Colour', cf(() => e.stroke.color, (v) => { e.stroke.color = v; })), row('Width', nf(() => e.stroke.width, (v) => { e.stroke.width = Math.max(0, v); }, { step: 0.5, min: 0 })),
        row('Dash', tf(() => e.stroke.dash || '', (v) => { e.stroke.dash = v; }, { placeholder: 'e.g. 6 3' })));
    }
  };
  draw(); return w;
};

// ---- inspector -------------------------------------------------------------------------------------------------------------------------
function fontOptions() { return fontFamilies().map(f => [f, f]); }
function textProps(e) {
  const t = e.text, box = h('div');
  const keys = Object.keys(P.data || {});
  box.append(section('Text',
    row('Content', tf(() => t.content, (v) => { t.content = v; }, { area: true, rows: 3 })),
    keys.length ? row('Insert field', selectInput('', [['', 'Insert {{field}}…'], ...keys.map(k => [k, k])], (v) => { if (v) { t.content += `{{${v}}}`; commit(); fullRefresh(); } })) : null,
    h('p', { class: 'hint' }, 'Double-click the text on the canvas to edit in place. Use ', h('code', null, '{{name}}'), ' to bind data; filters: ', h('code', null, '{{name | upper}}'), '.'),
    row('Font', sf(() => t.font, fontOptions(), (v) => { t.font = v; const ws = fontWeights(v); if (!ws.includes(t.weight)) t.weight = ws.includes(400) ? 400 : ws[0]; buildInspector(); })),
    row('Weight', sf(() => t.weight, fontWeights(t.font).map(w => [w, w]), (v) => { t.weight = +v; })),
    row('Size', nf(() => t.size, (v) => { t.size = Math.max(1, v); }, { min: 1 }), h('label', { style: { display: 'flex', gap: '4px', alignItems: 'center', fontSize: '12px' } }, cb(() => t.italic, (v) => { t.italic = v; }), 'Italic')),
    paintEditor('Colour', () => e.fill, (v) => { e.fill = v; }, { none: false }),
    row('Align', sf(() => t.align, [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['justify', 'Justify']], (v) => { t.align = v; })),
    row('Line height', nf(() => t.lineHeight, (v) => { t.lineHeight = Math.max(0.5, v); }, { step: 0.05 })),
    row('Letter space', nf(() => t.letterSpacing, (v) => { t.letterSpacing = v; }, { step: 0.5 })),
    row('Case', sf(() => t.transform, [['none', 'As typed'], ['uppercase', 'UPPERCASE'], ['lowercase', 'lowercase'], ['capitalize', 'Capitalize']], (v) => { t.transform = v; })),
    row('Underline', cb(() => t.underline, (v) => { t.underline = v; })),
    row('Auto height', cb(() => e.autoH, (v) => { e.autoH = v; if (!v) e.h = Math.max(e.h, boundsOf(e).h); buildInspector(); })),
    e.autoH ? null : row('Vertical', sf(() => t.valign, [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], (v) => { t.valign = v; }))));
  return box;
}
const csvOf = (e) => e.rows.map(r => e.columns.map(c => { const v = String(r[c.key] ?? ''); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(',')).join('\n');
function parseCsv(txt, cols) {
  return txt.split('\n').filter(l => l.trim()).map(line => {
    const cells = []; let cur2 = '', q = false;
    for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur2 += '"'; i++; } else if (ch === '"') q = false; else cur2 += ch; } else if (ch === '"') q = true; else if (ch === ',') { cells.push(cur2); cur2 = ''; } else cur2 += ch; }
    cells.push(cur2);
    return Object.fromEntries(cols.map((c, i) => [c.key, cells[i] ?? '']));
  });
}
function tableProps(e) {
  const box = h('div');
  const colsEl = h('div');
  const drawCols = () => {
    clear(colsEl);
    e.columns.forEach((c, i) => colsEl.append(h('div', { class: 'tuple', style: { gridTemplateColumns: '1fr 1.2fr 0.7fr 0.8fr 24px' } },
      tf(() => c.key, (v) => { c.key = v; }, { placeholder: 'key' }), tf(() => c.title, (v) => { c.title = v; }, { placeholder: 'title' }), tf(() => c.width, (v) => { c.width = v; }, { placeholder: '1*' }),
      sf(() => c.align, [['left', 'L'], ['center', 'C'], ['right', 'R']], (v) => { c.align = v; }),
      btn('✕', () => { e.columns.splice(i, 1); commit(); fullRefresh(); }, 'sm icon danger'))));
  };
  drawCols();
  box.append(section('Table',
    h('div', { class: 'hint' }, 'Columns: key · title · width (px or 1*) · align'), colsEl,
    h('div', { class: 'btns' }, btn('+ Column', () => { e.columns.push({ key: 'col' + (e.columns.length + 1), title: 'Column', width: '1*', align: 'left' }); commit(); fullRefresh(); }, 'sm')),
    row('Rows from data', tf(() => e.rowsKey, (v) => { e.rowsKey = v.trim(); }, { placeholder: 'data key, e.g. items' })),
    e.rowsKey ? h('p', { class: 'hint' }, `Rows come from the “${e.rowsKey}” array in the Data tab (objects keyed by column key).`) : row('Rows (CSV)', tf(() => csvOf(e), (v) => { e.rows = parseCsv(v, e.columns); }, { area: true, rows: 5 })),
    row('Font', sf(() => e.font, fontOptions(), (v) => { e.font = v; })),
    row('Size', nf(() => e.fontSize, (v) => { e.fontSize = Math.max(6, v); }), cf(() => e.color, (v) => { e.color = v; })),
    row('Header', cf(() => e.headerFill, (v) => { e.headerFill = v; }), cf(() => e.headerColor, (v) => { e.headerColor = v; })),
    row('Zebra / line', cf(() => e.zebra || '#ffffff', (v) => { e.zebra = v; }), cf(() => e.border, (v) => { e.border = v; })),
    row('Padding', nf(() => e.padding, (v) => { e.padding = Math.max(0, v); }))));
  return box;
}
function elementInspector(e) {
  const root = h('div');
  root.append(section(e.type[0].toUpperCase() + e.type.slice(1),
    row('Name', tf(() => e.name, (v) => { e.name = v; })),
    h('div', { class: 'two-col' }, row('X', nf(() => e.x, (v) => { e.x = v; })), row('Y', nf(() => e.y, (v) => { e.y = v; }))),
    h('div', { class: 'two-col' }, row('W', nf(() => e.w, (v) => { e.w = Math.max(1, v); })), e.type === 'line' || (e.type === 'text' && e.autoH) ? h('span') : row('H', nf(() => e.h, (v) => { e.h = Math.max(1, v); }))),
    row('Rotate', nf(() => e.rotate || 0, (v) => { e.rotate = v; }, { step: 1 })),
    row('Opacity', rf(() => e.opacity, (v) => { e.opacity = v; }, { min: 0, max: 1, step: 0.01 })),
    h('div', { class: 'align-bar' }, [['left', '⇤'], ['hcenter', '↔'], ['right', '⇥'], ['top', '⤒'], ['vcenter', '↕'], ['bottom', '⤓']].map(([k, l]) => h('button', { title: 'Align to page: ' + k, onclick: () => align(k) }, l)))));
  if (e.type === 'text') root.append(textProps(e));
  else if (e.type === 'table') root.append(tableProps(e));
  else if (e.type === 'image') {
    root.append(section('Image',
      h('div', { class: 'btns' }, btn('Replace image…', () => replaceImage(e), 'sm')),
      row('Data field', tf(() => e.src && /^\{\{/.test(e.src) ? e.src : '', (v) => { if (v.trim()) e.src = v.trim(); }, { placeholder: '{{photo}}' })),
      row('Fit', sf(() => e.fit, [['contain', 'Contain'], ['cover', 'Cover (crop)'], ['fill', 'Stretch']], (v) => { e.fit = v; })),
      row('Mask', sf(() => (e.clip === 'circle' ? 'circle' : +e.clip > 0 ? 'round' : 'none'), [['none', 'None'], ['circle', 'Circle'], ['round', 'Rounded']], (v) => { e.clip = v === 'circle' ? 'circle' : v === 'round' ? 12 : 0; buildInspector(); })),
      +e.clip > 0 ? row('Radius', nf(() => +e.clip, (v) => { e.clip = Math.max(1, v); })) : null));
  } else {
    if (e.type !== 'line') root.append(section('Fill', paintEditor('Fill', () => e.fill, (v) => { e.fill = v; })));
    if (e.type === 'rect') root.append(section('Corners', row('Radius', nf(() => e.radius || 0, (v) => { e.radius = Math.max(0, v); }, { min: 0 }))));
    if (e.type === 'polygon') root.append(section('Shape', row('Sides', nf(() => e.sides, (v) => { e.sides = Math.max(3, Math.min(60, Math.round(v))); }, { min: 3, max: 60 })), row('Star depth', rf(() => e.inner ?? 1, (v) => { e.inner = v; }, { min: 0.2, max: 1, step: 0.01 })), h('p', { class: 'hint' }, '1 = regular polygon; lower = star.')));
    root.append(section(e.type === 'line' ? 'Line' : 'Stroke', strokeEditor(e)));
  }
  root.append(section('Arrange', h('div', { class: 'btns' },
    btn('Forward', () => order('up'), 'sm'), btn('Backward', () => order('down'), 'sm'), btn('To front', () => order('front'), 'sm'), btn('To back', () => order('back'), 'sm'),
    btn(e.locked ? 'Unlock' : 'Lock', () => { e.locked = !e.locked; commit(); buildInspector(); drawLayers(); drawOverlay(); }, 'sm'), btn('Duplicate', dup, 'sm'), btn('Delete', del, 'sm danger'))));
  return root;
}
function pageInspector() {
  const root = h('div');
  const presetNames = Object.keys(PAGE_PRESETS);
  const match = presetNames.find(n => Math.abs(PAGE_PRESETS[n][0] - P.width) < 1 && Math.abs(PAGE_PRESETS[n][1] - P.height) < 1) || 'custom';
  root.append(section('Page',
    row('Design name', tf(() => P.name, (v) => { P.name = v; })),
    row('Size', selectInput(match, [...presetNames.map(n => [n, n]), ['custom', 'Custom…']], (v) => { if (v !== 'custom') { [P.width, P.height] = PAGE_PRESETS[v]; commit(); fullRefresh(); ctxRef.stage.fit(); } })),
    h('div', { class: 'two-col' }, row('Width', nf(() => P.width, (v) => { P.width = Math.max(50, v); })), row('Height', nf(() => P.height, (v) => { P.height = Math.max(50, v); }))),
    h('div', { class: 'btns' }, btn('Swap orientation', () => { [P.width, P.height] = [P.height, P.width]; commit(); fullRefresh(); ctxRef.stage.fit(); }, 'sm')),
    h('p', { class: 'hint' }, 'Units are CSS px (96 per inch). All pages share this size.')));
  root.append(section('Background', paintEditor('Background', () => cur().background, (v) => { cur().background = v; })));
  const fl = h('div');
  const drawFonts = () => { clear(fl); fl.append(h('p', { class: 'hint' }, fontFamilies().join(' · '))); };
  drawFonts();
  root.append(section('Fonts', fl, h('div', { class: 'btns' }, btn('Add font file (.ttf)…', async () => {
    const r = await pickFile('.ttf,.otf', 'buffer'); if (!r) return;
    const fam = prompt('Family name for this font:', r.file.name.replace(/\.[^.]+$/, '').replace(/[-_](Regular|Bold|Italic|Light|Medium).*$/i, ''));
    if (!fam) return;
    try { const bytes = new Uint8Array(r.data); const f = addCustomFont(fam, bytes); P.fonts.push({ family: fam, b64: toBase64(bytes) }); toast(`Added ${fam} (${f.weight}${f.style === 'italic' ? ' italic' : ''})`); drawFonts(); renderNow(); autosave(); }
    catch (e) { toast('Font error: ' + e.message, 4000); }
  }, 'sm')), h('p', { class: 'hint' }, 'Custom fonts are embedded in saved projects and in exported PDFs (as subsets).')));
  return root;
}
function multiInspector() {
  return h('div', null, section(`${sel.length} objects selected`,
    h('div', { class: 'align-bar' }, [['left', 'Left'], ['hcenter', 'Center'], ['right', 'Right']].map(([k, l]) => h('button', { onclick: () => align(k) }, l))),
    h('div', { class: 'align-bar' }, [['top', 'Top'], ['vcenter', 'Middle'], ['bottom', 'Bottom']].map(([k, l]) => h('button', { onclick: () => align(k) }, l))),
    h('div', { class: 'btns' }, btn('Duplicate', dup, 'sm'), btn('Delete', del, 'sm danger'), btn('To front', () => order('front'), 'sm'), btn('To back', () => order('back'), 'sm'))));
}
function dataTab() {
  const ta = h('textarea', { class: 'json-area', value: JSON.stringify(P.data, null, 2), spellcheck: false });
  const msg = h('div', { class: 'hint' }, 'Valid JSON');
  ta.oninput = () => { try { P.data = JSON.parse(ta.value); msg.textContent = 'Valid JSON'; msg.style.color = ''; schedule(); } catch (e) { msg.textContent = e.message; msg.style.color = '#dc2626'; } };
  ta.onchange = () => commit();
  return h('div', null, section('Sample data',
    h('p', { class: 'hint' }, 'Placeholders like ', h('code', null, '{{name}}'), ' in text, ', h('code', null, '{{photo}}'), ' in images and “rows from data” in tables read from this JSON. It is also saved as the template’s sample data.'), ta, msg));
}
function exportTab() {
  const extras = [
    btn('Template .js', () => download(`${slug()}.js`, toTemplateModule(P, P.data, measured), 'text/javascript')),
    btn('Open code in Code tab →', () => ctxRef.go('code', { source: toTemplateModule(P, P.data, measured), label: P.name, data: P.data })),
    btn('SVG template(s)', () => toSvgTemplates(P, P.data).forEach((s, i) => setTimeout(() => download(`${slug()}-${i + 1}.template.svg`, s, 'image/svg+xml'), i * 250))),
    btn('Project .json', () => download(`${slug()}.folio.json`, JSON.stringify({ ...JSON.parse(snapshot()), fonts: P.fonts }), 'application/json'))
  ];
  return h('div', null, exportPanel({ getDoc: () => buildDoc(P, P.data).doc, getName: () => P.name, getPage: () => pageIdx, extras }),
    h('div', { class: 'p-body' }, h('p', { class: 'hint' }, h('b', null, 'Template .js'), ' = a Folio template module (register it with Folio.registerTemplate). ',
      h('b', null, 'SVG template'), ' = plain SVG with {{placeholders}} for Folio.fromSVG(svg, data) (tables are baked in).')));
}
const slug = () => P.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'design';

function buildInspector() {
  fields = [];
  const body = dom.body; if (!body) return;
  clear(body);
  if (tab === 'design') {
    if (sel.length === 1 && byId(sel[0])) body.append(elementInspector(byId(sel[0])));
    else if (sel.length > 1) body.append(multiInspector());
    else body.append(pageInspector());
  } else if (tab === 'data') body.append(dataTab());
  else body.append(exportTab());
}

// ---- left panel ------------------------------------------------------------------------------------------------------------------------------------------
const ICON = {
  rect: '<rect x="4" y="6" width="16" height="12" rx="2"/>', ellipse: '<circle cx="12" cy="12" r="8"/>', line: '<path d="M4 18 20 6"/>',
  polygon: '<path d="m12 3 2.7 6 6.3.6-4.8 4.3 1.5 6.3L12 17l-5.7 3.2 1.5-6.3L3 9.6 9.3 9z"/>', text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="1.8"/><path d="m21 16-5-5-8 8"/>', table: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 15h18M9 5v14"/>'
};
function palette() {
  const items = [['text', 'Text'], ['rect', 'Box'], ['ellipse', 'Ellipse'], ['line', 'Line'], ['polygon', 'Star'], ['image', 'Image'], ['table', 'Table']];
  return h('div', { class: 'palette' }, items.map(([t, l]) => h('button', { title: `Add ${l}`, onclick: () => (t === 'image' ? addImageEl() : t === 'polygon' ? addEl('polygon', { inner: 0.5, name: 'Star' }) : addEl(t)) },
    h('span', { html: `<svg viewBox="0 0 24 24">${ICON[t]}</svg>` }), l)));
}
function drawLayers() {
  const box = dom.layers; if (!box) return;
  clear(box);
  const els = cur().elements;
  [...els].reverse().forEach((e) => {
    const row2 = h('div', { class: 'layer' + (sel.includes(e.id) ? ' on' : ''), draggable: 'true' },
      h('span', { class: 'ty' }, { text: 'T', rect: '▭', ellipse: '◯', line: '╱', polygon: '★', image: '▣', table: '▦' }[e.type]),
      h('span', { class: 'nm', title: e.name }, e.name),
      h('button', { class: e.hidden ? '' : 'on', title: 'Show / hide', onclick: (ev) => { ev.stopPropagation(); e.hidden = !e.hidden; commit(); schedule(); } }, e.hidden ? '○' : '●'),
      h('button', { class: e.locked ? 'on' : '', title: 'Lock', onclick: (ev) => { ev.stopPropagation(); e.locked = !e.locked; commit(); drawLayers(); drawOverlay(); } }, e.locked ? '🔒' : '🔓'));
    row2.onclick = (ev) => setSel(ev.shiftKey ? (sel.includes(e.id) ? sel.filter(i => i !== e.id) : [...sel, e.id]) : [e.id]);
    row2.ondragstart = (ev) => ev.dataTransfer.setData('text/plain', e.id);
    row2.ondragover = (ev) => { ev.preventDefault(); row2.classList.add('drop'); };
    row2.ondragleave = () => row2.classList.remove('drop');
    row2.ondrop = (ev) => {
      ev.preventDefault(); const id = ev.dataTransfer.getData('text/plain'); if (id === e.id) return;
      const arr = cur().elements, from = arr.findIndex(x => x.id === id), [m] = arr.splice(from, 1), to = arr.findIndex(x => x.id === e.id);
      arr.splice(to + 1, 0, m); commit(); drawLayers(); schedule();
    };
    box.append(row2);
  });
  if (!els.length) box.append(h('p', { class: 'hint', style: { padding: '0 8px' } }, 'Empty page. Add objects above, or drop an image here.'));
}
function drawPages() {
  const box = dom.pages; if (!box) return; clear(box);
  P.pages.forEach((_, i) => box.append(h('button', { class: i === pageIdx ? 'on' : '', onclick: () => { pageIdx = i; sel = []; fullRefresh(); } }, i + 1)));
  box.append(btn('+', () => { P.pages.push(newPage()); pageIdx = P.pages.length - 1; sel = []; commit(); fullRefresh(); }, 'icon'),
    btn('Duplicate', () => { const c = clone(cur()); c.id = Math.random().toString(36).slice(2, 7); c.elements.forEach(e => { e.id = Math.random().toString(36).slice(2, 9); }); P.pages.splice(pageIdx + 1, 0, c); pageIdx++; commit(); fullRefresh(); }, 'sm'),
    btn('Delete', () => { if (P.pages.length < 2) return toast('A design needs at least one page'); P.pages.splice(pageIdx, 1); pageIdx = Math.max(0, pageIdx - 1); sel = []; commit(); fullRefresh(); }, 'sm danger'));
}
function savedMap() { try { return JSON.parse(localStorage.getItem('folio-studio-saved') || '{}'); } catch { return {}; } }
function projectSection() {
  const saved = savedMap(), names = Object.keys(saved);
  return h('div', { class: 'p-body' },
    row('New from', selectInput('', [['', 'Choose starter…'], ...Object.keys(STARTERS).map(k => [k, k])], (v) => { if (v && confirm('Replace the current design?')) { loadProject(STARTERS[v]()); fullRefresh(); ctxRef.stage.fit(); } })),
    h('div', { class: 'btns' },
      btn('Open file…', async () => { const r = await pickFile('.json,application/json', 'text'); if (!r) return; try { loadProject(JSON.parse(r.data)); fullRefresh(); ctxRef.stage.fit(); } catch (e) { toast('Not a Folio project: ' + e.message, 3500); } }, 'sm'),
      btn('Save file', () => download(`${slug()}.folio.json`, JSON.stringify({ ...JSON.parse(snapshot()), fonts: P.fonts }), 'application/json'), 'sm'),
      btn('Save in browser', () => { try { const m = savedMap(); m[P.name] = { ...JSON.parse(snapshot()), fonts: P.fonts }; localStorage.setItem('folio-studio-saved', JSON.stringify(m)); toast('Saved in this browser'); drawLeftParts(); } catch { toast('Browser storage is full; use Save file', 3500); } }, 'sm')),
    names.length ? row('Saved', selectInput('', [['', 'Open saved…'], ...names.map(n => [n, n])], (v) => { if (v) { loadProject(saved[v]); fullRefresh(); ctxRef.stage.fit(); } })) : null,
    names.length ? h('div', { class: 'btns' }, btn('Delete a saved design…', () => { const n = prompt('Delete which saved design?\n' + names.join('\n')); if (n && saved[n]) { delete saved[n]; localStorage.setItem('folio-studio-saved', JSON.stringify(saved)); drawLeftParts(); } }, 'sm')) : null);
}
function drawLeftParts() { drawPages(); drawLayers(); if (dom.project) { clear(dom.project); dom.project.append(projectSection()); } }

// ---- keyboard / paste / drop ------------------------------------------------------------------------------------------------------------------------------------
function onKey(ev) {
  if (editing || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable) return;
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
  else if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); }
  else if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); dup(); }
  else if (mod && ev.key.toLowerCase() === 'c') { copySel(); }
  else if (mod && ev.key.toLowerCase() === 'v') { pasteSel(); }
  else if (mod && ev.key.toLowerCase() === 'a') { ev.preventDefault(); setSel(cur().elements.filter(e => !e.hidden && !e.locked).map(e => e.id)); }
  else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); del(); }
  else if (ev.key === 'Escape') setSel([]);
  else if (ev.key.startsWith('Arrow') && sel.length) {
    ev.preventDefault(); const d = ev.shiftKey ? 10 : 1;
    for (const e of selEls()) { if (e.locked) continue; if (ev.key === 'ArrowLeft') e.x -= d; if (ev.key === 'ArrowRight') e.x += d; if (ev.key === 'ArrowUp') e.y -= d; if (ev.key === 'ArrowDown') e.y += d; }
    commit(); schedule();
  }
}
function onPaste(ev) {
  const f = [...(ev.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
  if (f && !/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) { ev.preventDefault(); dropImage(f); }
}

// ---- mode ------------------------------------------------------------------------------------------------------------------------------------------------------------------
export const designer = {
  id: 'designer', label: 'Designer',
  enter(ctx, payload) {
    ctxRef = ctx;
    const { stage } = ctx;
    window.__folio = { get P() { return P; }, get sel() { return sel; }, get pageIdx() { return pageIdx; }, measured: () => measured };
    if (!P) {
      let saved = null; try { saved = JSON.parse(localStorage.getItem('folio-studio-project') || 'null'); } catch { /* ignore */ }
      loadProject(saved?.pages?.length ? saved : STARTERS.Certificate());
    }
    if (payload?.starter) loadProject(STARTERS[payload.starter]());
    dom = {};
    // top actions
    dom.undo = btn('↶ Undo', undo); dom.redo = btn('↷ Redo', redo);
    ctx.topActions.append(dom.undo, dom.redo, btn('Download PDF', () => { try { const b = buildDoc(P, P.data).doc.toPDF(); download(`${slug()}.pdf`, b, 'application/pdf'); toast(`PDF · ${(b.length / 1024).toFixed(0)} KB`); } catch (e) { toast(e.message, 4000); } }, 'primary'));
    // stage extras
    const snapBtn = h('button', { class: snapOn ? 'on' : '', title: 'Snap to page and other objects (hold Alt to bypass)', onclick: () => { snapOn = !snapOn; snapBtn.classList.toggle('on', snapOn); } }, 'Snap');
    ctx.stageExtra.append(snapBtn, h('span', { class: 'hint', style: { margin: '0 0 0 6px' } }, 'Drag · resize · rotate · double-click text'));
    // left
    dom.layers = h('div', { class: 'layers' }); dom.pages = h('div', { class: 'pagelist' }); dom.project = h('div');
    ctx.left.append(h('div', { class: 'p-head' }, 'Add'), palette(), h('div', { class: 'p-head' }, 'Layers'), dom.layers, h('div', { class: 'p-head' }, 'Pages'), dom.pages, h('div', { class: 'p-head' }, 'Project'), dom.project);
    // right
    dom.body = h('div');
    const bar = tabs([['design', 'Design'], ['data', 'Data'], ['export', 'Export']], tab, (id) => { tab = id; buildInspector(); });
    ctx.right.append(bar, dom.body);
    stage.onZoom = () => { if (stage.overlay) drawOverlay(); };
    document.addEventListener('keydown', onKey); document.addEventListener('paste', onPaste);
    dom.drop = (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/')); if (f) dropImage(f); };
    const vp = document.getElementById('viewport'); vp.addEventListener('drop', dom.drop); vp.addEventListener('dragover', dom.over = (e) => e.preventDefault());
    fullRefresh(); stage.fit();
    // fit again once fonts/layout settle
    setTimeout(() => stage.fit(), 60);
  },
  leave() {
    document.removeEventListener('keydown', onKey); document.removeEventListener('paste', onPaste);
    const vp = document.getElementById('viewport'); if (dom.drop) { vp.removeEventListener('drop', dom.drop); vp.removeEventListener('dragover', dom.over); }
    session = null; editing = null; sel = [];
  }
};
