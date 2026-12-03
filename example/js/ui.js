// Example UI toolkit: tiny DOM helpers + reusable form widgets. No dependencies.
// This is the example's own toolkit — the headless core never imports it.
// Queries are scoped to the document; the example is a single page.
import { ic } from './icons.js';
export { ic };
export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
export const clear = (el) => { el.replaceChildren(); return el; };
export const debounce = (fn, ms = 120) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const uid = () => Math.random().toString(36).slice(2, 9);

let toastTimer;
export function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
export function download(name, data, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const readFile = (file, as = 'dataURL') => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej;
  as === 'text' ? r.readAsText(file) : as === 'buffer' ? r.readAsArrayBuffer(file) : r.readAsDataURL(file);
});
export const pickFile = (accept, as) => new Promise((res) => {
  const i = h('input', { type: 'file', accept, onchange: async () => { const f = i.files[0]; res(f ? { file: f, data: await readFile(f, as) } : null); } });
  i.click();
});

// ---- layout widgets ----
export const row = (label, ...ctrls) => h('div', { class: 'row' }, h('label', null, label), ctrls.length > 1 ? h('div', { class: 'inline' }, ctrls) : ctrls[0]);
export const section = (title, ...body) => h('div', { class: 'p-sec' }, h('div', { class: 'p-head' }, title), h('div', { class: 'p-body' }, body));
export function tabs(items, initial, onChange, opts = {}) {
  // items: [id, label, icon?] — the same component drives the mode rail
  // (vertical, icons) and every panel tab bar (horizontal, icons + labels).
  const bar = h('div', { class: 'tabs' + (opts.vertical ? ' vertical' : '') + (opts.className ? ' ' + opts.className : ''), role: 'tablist' });
  const draw = (cur) => {
    clear(bar);
    items.forEach(([id, label, icn]) => {
      // Vertical (rail) tabs show the label as a styled CSS tooltip
      // (data-tip) and hide the text label — no native `title`, or the
      // browser would show a second tooltip next to the CSS one.
      // Horizontal tab bars keep the visible label and the native title.
      const props = { class: id === cur ? 'on' : '', 'data-id': id, role: 'tab', 'aria-selected': String(id === cur),
        onclick: () => { draw(id); onChange(id); } };
      if (opts.vertical) props['data-tip'] = label;
      else props.title = label;
      bar.append(h('button', props, icn ? ic(icn) : null, opts.vertical ? h('span', { class: 'tab-label' }, label) : h('span', null, label)));
    });
  };
  draw(initial);
  return bar;
}
/** A reusable tabbed panel: a tab bar plus a body that the caller fills.
 *  Used by both side panels so left and right tabs behave the same. */
export function panelTabs(items, initial, onChange, opts = {}) {
  const wrap = h('div', { class: 'panel-tabs' });
  const body = h('div', { class: 'panel-body' });
  const bar = tabs(items, initial, (id) => { onChange(id, body); }, opts);
  wrap.append(bar, body);
  onChange(initial, body);
  return { wrap, body, bar };
}
export const btn = (label, onclick, cls = '') => h('button', { class: 'btn ' + cls, onclick }, label);
/** Icon button: an icon with an optional label and title. Icon-only
 *  buttons get an aria-label (P1-27) — a `title` tooltip alone is not
 *  exposed to assistive technology. */
export function iconBtn(name, onclick, { label = '', title = '', cls = '' } = {}) {
  return h('button', { class: 'icon-btn ' + cls, title: title || label, 'aria-label': title || label || name, onclick }, ic(name), label ? h('span', null, label) : null);
}

export function textInput(value, onInput, attrs = {}) {
  return h('input', { type: 'text', value: value ?? '', oninput: (e) => onInput(e.target.value), ...attrs });
}
export function numInput(value, onInput, attrs = {}) {
  return h('input', { type: 'number', step: 'any', value: value ?? 0, oninput: (e) => { if (e.target.value !== '') onInput(parseFloat(e.target.value)); }, ...attrs });
}
export function selectInput(value, options, onChange) {
  const s = h('select', { onchange: (e) => onChange(e.target.value) },
    options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(v) === String(value) }, l); }));
  return s;
}
export function colorInput(value, onInput) {
  const v = /^#[0-9a-f]{6}$/i.test(value) ? value : toHex6(value);
  return h('input', { type: 'color', value: v, oninput: (e) => onInput(e.target.value) });
}
export function toHex6(c) {
  const ctx = document.createElement('canvas').getContext('2d'); ctx.fillStyle = '#000'; ctx.fillStyle = c || '#000';
  const s = ctx.fillStyle; return /^#[0-9a-f]{6}$/i.test(s) ? s : '#000000';
}

/** A gallery picker panel: a list of assets (thumbnail + name + kind) plus an
 *  "Add by URL" row. `assetsFn` returns the current assets (a function, so
 *  the list is always fresh); `onPick(asset)` runs when one is chosen;
 *  `addAssetUrl(url, label)` ingests a URL into the gallery (optional).
 *  Returns the picker element, with a .refresh() method to rebuild it. */
export function galleryPickerEl(assetsFn, onPick, addAssetUrl, label = '') {
  const picker = h('div', { class: 'gallery-picker' });
  const draw = () => {
    clear(picker);
    const list = (typeof assetsFn === 'function' ? assetsFn() : assetsFn) || [];
    if (!list.length) picker.append(h('p', { class: 'hint' }, 'No assets yet — add one in the Library › Assets tab, or paste a URL below.'));
    for (const a of list) {
      picker.append(h('button', { class: 'picker-row', onclick: () => onPick(a) },
        h('img', { src: a.src, alt: '' }), h('span', { class: 't' }, a.name), h('span', { class: 'kind' }, a.kind), h('span', { class: 'dims' }, `${a.w}×${a.h}`)));
    }
    if (addAssetUrl) {
      const url = h('input', { type: 'text', placeholder: 'https://…/logo.png' });
      const add = btn('Add by URL', async () => {
        const u = url.value.trim(); if (!u) return;
        add.disabled = true;
        try { const asset = await addAssetUrl(u, label); onPick(asset); }
        catch (e) { toast(e.message, 4000); }
        add.disabled = false;
      }, 'sm');
      picker.append(h('div', { class: 'picker-url' }, url, add));
    }
  };
  picker.refresh = draw;
  draw();
  return picker;
}

// ---- data form generator: builds inputs for any JSON-like object, mutating it in place ----
// opts.assets: () => asset[] (or an asset array) — the gallery an image field
// can pick from. opts.addAssetUrl: async (url, label) => asset — ingests a URL
// into the gallery and returns the new asset. Both come from assetFormOpts().
export function dataForm(obj, onChange, opts = {}) {
  const root = h('div', { class: 'form' });
  const fieldFor = (label, val, set, remove) => {
    if (val === null || (typeof val === 'string' && /photo|image|logo|avatar/i.test(label))) return imageField(label, val, set);
    if (typeof val === 'string') {
      const multi = val.length > 64 || val.includes('\n');
      const el = multi ? h('textarea', { rows: Math.min(6, Math.ceil(val.length / 40)), value: val, oninput: (e) => { set(e.target.value); onChange(); } })
        : h('input', { type: 'text', value: val, oninput: (e) => { set(e.target.value); onChange(); } });
      return h('div', { class: 'row' }, h('label', { title: label }, label), el);
    }
    if (typeof val === 'number') return row(label, h('input', { type: 'number', step: 'any', value: val, oninput: (e) => { if (e.target.value !== '') { set(parseFloat(e.target.value)); onChange(); } } }));
    if (typeof val === 'boolean') return row(label, h('input', { type: 'checkbox', checked: val, onchange: (e) => { set(e.target.checked); onChange(); } }));
    if (Array.isArray(val)) return arrayField(label, val);
    if (val && typeof val === 'object') return objectField(label, val);
    return null;
  };
  const imageField = (label, val, set) => {
    const img = h('img', { src: val || '', style: { visibility: val ? 'visible' : 'hidden' } });
    const buttons = h('div', { class: 'imgfield' }, img,
      btn('Choose…', async () => { const r = await pickFile('image/png,image/jpeg'); if (r) { set(r.data); img.src = r.data; img.style.visibility = 'visible'; onChange(); } }, 'sm'),
      btn('Clear', () => { set(null); img.style.visibility = 'hidden'; onChange(); }, 'sm'));
    const wrap = h('div', { class: 'imgfield-wrap' }, buttons);
    // Gallery picker: pick an asset from the gallery, or add one by URL.
    if (opts.assets) {
      const picker = galleryPickerEl(opts.assets, (a) => { set(a.src); img.src = a.src; img.style.visibility = 'visible'; picker.hidden = true; onChange(); }, opts.addAssetUrl, label);
      picker.hidden = true;
      buttons.append(btn('Gallery…', () => { if (picker.hidden) { picker.refresh(); picker.hidden = false; } else picker.hidden = true; }, 'sm'));
      wrap.append(picker);
    }
    return row(label, wrap);
  };
  const objectField = (label, o) => {
    const fs = h('fieldset', { class: 'group' }, h('legend', null, label));
    for (const k of Object.keys(o)) { const f = fieldFor(k, o[k], (v) => { o[k] = v; }); if (f) fs.append(f); }
    return fs;
  };
  const arrayField = (label, arr) => {
    const box = h('fieldset', { class: 'group' }, h('legend', null, `${label} (${arr.length})`));
    const list = h('div');
    const redraw = () => {
      clear(list); box.querySelector('legend').textContent = `${label} (${arr.length})`;
      arr.forEach((item, i) => {
        const del = btn('✕', (e) => { e.preventDefault(); arr.splice(i, 1); redraw(); onChange(); }, 'sm icon danger');
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const title = Object.values(item).find(v => typeof v === 'string') || `#${i + 1}`;
          const d = h('details', { class: 'item' }, h('summary', null, h('span', { class: 't' }, title), del));
          const inn = h('div', { class: 'in' });
          for (const k of Object.keys(item)) { const f = fieldFor(k, item[k], (v) => { item[k] = v; }); if (f) inn.append(f); }
          d.append(inn); list.append(d);
        } else if (Array.isArray(item)) {
          const cols = item.map((v) => (typeof v === 'number' ? '0.7fr' : '1fr')).join(' ');
          const t = h('div', { class: 'tuple', style: { gridTemplateColumns: cols + ' 26px' } },
            item.map((v, j) => h('input', { type: typeof v === 'number' ? 'number' : 'text', step: 'any', value: v,
              oninput: (e) => { item[j] = typeof v === 'number' ? parseFloat(e.target.value) || 0 : e.target.value; onChange(); } })), del);
          list.append(t);
        } else {
          list.append(h('div', { class: 'tuple', style: { gridTemplateColumns: '1fr 26px' } },
            h('input', { type: typeof item === 'number' ? 'number' : 'text', value: item, oninput: (e) => { arr[i] = typeof item === 'number' ? parseFloat(e.target.value) || 0 : e.target.value; onChange(); } }), del));
        }
      });
    };
    redraw();
    box.append(list, btn('+ Add', () => {
      const last = arr[arr.length - 1];
      arr.push(last === undefined ? '' : clone(last)); redraw(); onChange();
    }, 'sm'));
    return box;
  };
  for (const k of Object.keys(obj)) { const f = fieldFor(k, obj[k], (v) => { obj[k] = v; }); if (f) root.append(f); }
  return root;
}

// ---- data as inputs, from a JSON string ----
// Parses a JSON string into an object and renders it with dataForm (real
// labelled inputs, not a raw JSON textarea). `setData` receives the mutated
// object (the mode controllers accept an object and stringify it). An
// "add field" row lets the user grow an empty or sparse data object.
export function jsonDataForm(jsonStr, setData, onChange, opts = {}) {
  const box = h('div');
  let obj = {};
  try { const p = JSON.parse(jsonStr || '{}'); if (p && typeof p === 'object' && !Array.isArray(p)) obj = p; } catch { obj = {}; }
  const render = () => {
    clear(box);
    box.append(dataForm(obj, () => { setData(obj); onChange && onChange(); }, opts));
    const key = h('input', { type: 'text', placeholder: 'new field name…' });
    const add = btn('Add field', () => {
      const k = key.value.trim();
      if (!k || k in obj) return;
      obj[k] = '';
      setData(obj); onChange && onChange();
      render();
    }, 'sm');
    box.append(h('div', { class: 'add-field' }, key, add));
  };
  render();
  return box;
}
