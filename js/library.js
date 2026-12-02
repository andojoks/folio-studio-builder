// Library mode: pick a bundled template, edit its data and theme, preview live, download.
import { h, clear, section, tabs, btn, row, dataForm, debounce, clone, colorInput, toast, selectInput } from './ui.js';
import { Folio, registry } from './engine.js';
import { exportPanel } from './exports.js';

const state = { name: 'certificate', data: null, themeName: null, themeOv: {}, tab: 'data', doc: null };
const thumbs = new Map();

function load(name) {
  const t = Folio.template(name);
  state.name = name; state.data = clone(t.sample); state.themeName = Object.keys(t.themes || {})[0] || null; state.themeOv = {};
}
function build(name = state.name, data = state.data, themeName = state.themeName, ov = state.themeOv) {
  const t = Folio.template(name);
  const opts = { fontRegistry: registry };
  if (themeName && t.themes) opts.theme = { ...t.themes[themeName], ...ov };
  return Folio.fromTemplate(name, clone(data), opts);
}

export const library = {
  id: 'library', label: 'Library',
  enter(ctx, payload) {
    const { stage } = ctx;
    if (!state.data) load(state.name);
    if (payload?.template) { load(payload.template); }
    ctx.stageExtra.append(h('span', { class: 'hint', style: { margin: 0 } }, 'Edit the data on the right — the preview updates live.'));

    const refresh = debounce(() => {
      try { state.doc = build(); stage.show(state.doc); ctx.status(`${Folio.template(state.name).title} · ${state.doc.pages.length} page(s)`); }
      catch (e) { stage.error(e); }
    }, 90);

    // ---- left: gallery
    const cards = h('div', { class: 'cards' });
    const drawCards = () => {
      clear(cards);
      for (const t of Folio.templates) {
        const th = h('div', { class: 'thumb' }, thumbs.has(t.name) ? '' : h('span', { class: 'ph' }, 'Rendering…'));
        if (thumbs.has(t.name)) th.innerHTML = thumbs.get(t.name);
        cards.append(h('button', { class: 'card' + (t.name === state.name ? ' on' : ''), onclick: () => { load(t.name); drawCards(); drawRight(); refresh(); stage.fit(); } },
          th, h('div', { class: 'meta' }, h('b', null, t.title), h('span', null, t.description))));
        if (!thumbs.has(t.name)) setTimeout(() => {
          try { const svg = build(t.name, Folio.template(t.name).sample, Object.keys(Folio.template(t.name).themes || {})[0], {}).toSVG(0).replace(/^<\?xml[^>]*\?>\s*/, ''); thumbs.set(t.name, svg); th.innerHTML = svg; }
          catch (e) { th.textContent = 'preview failed'; }
        }, 30);
      }
    };
    ctx.left.append(h('div', { class: 'p-head' }, 'Templates'), cards);
    drawCards();

    // ---- right: tabs
    const body = h('div');
    const drawRight = () => {
      const t = Folio.template(state.name);
      const bar = tabs([['data', 'Data'], ['theme', 'Theme'], ['export', 'Export']], state.tab, (id) => { state.tab = id; drawBody(); });
      clear(ctx.right); ctx.right.append(bar, body); drawBody();
      void t;
    };
    const drawBody = () => {
      clear(body);
      const t = Folio.template(state.name);
      if (state.tab === 'data') {
        body.append(h('div', { class: 'p-body' },
          h('p', { class: 'hint' }, `Every field of the “${t.title}” template. Changes render instantly; nothing is uploaded anywhere.`),
          dataForm(state.data, refresh),
          h('div', { class: 'btns' }, btn('Reset to sample data', () => { load(state.name); drawBody(); refresh(); }, 'sm'))));
      } else if (state.tab === 'theme') {
        const names = Object.keys(t.themes || {});
        if (!names.length) { body.append(h('div', { class: 'p-body' }, h('p', { class: 'hint' }, 'This template has no themes.'))); return; }
        const cur = { ...t.themes[state.themeName], ...state.themeOv };
        body.append(section('Theme',
          h('div', { class: 'chips' }, names.map(n => h('button', { class: 'chip' + (n === state.themeName ? ' on' : ''), onclick: () => { state.themeName = n; state.themeOv = {}; drawBody(); refresh(); } }, n))),
          h('div', { class: 'swatches' }, Object.keys(t.themes[state.themeName]).filter(k => /^#/.test(cur[k])).map(k =>
            h('label', null, colorInput(cur[k], (v) => { state.themeOv[k] = v; refresh(); }), k))),
          h('p', { class: 'hint' }, 'Tweak individual colours; they override the selected preset.'),
          h('div', { class: 'btns' }, btn('Reset colours', () => { state.themeOv = {}; drawBody(); refresh(); }, 'sm'))));
      } else {
        body.append(exportPanel({ getDoc: () => state.doc || build(), getName: () => state.name, getPage: () => ctx.stage.page,
          extras: [btn('Edit this template’s code →', () => ctx.go('code', { template: state.name, data: state.data, theme: state.themeName ? { ...t.themes[state.themeName], ...state.themeOv } : undefined })),
            btn('Copy data as JSON', async () => { await navigator.clipboard.writeText(JSON.stringify(state.data, null, 2)); toast('Data copied'); })] }),
        h('div', { class: 'p-body' }, h('p', { class: 'hint' }, 'Tip: the same data object works in Node: ', h('code', null, `Folio.fromTemplate('${state.name}', data)`), '.')));
      }
    };
    drawRight();
    refresh();
    stage.fit();
  },
  leave() {}
};
