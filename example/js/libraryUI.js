// Library UI for the example: template gallery + data/theme/export tabs.
// Driven entirely by the headless Library controller (studio.library).
import { h, clear, section, tabs, btn, row, dataForm, debounce, colorInput, toast, selectInput } from './ui.js';
import { exportPanel } from './exportUI.js';

export function mountLibraryUI(studio, els) {
  const lib = studio.library;
  const { left, right, topActions, stageExtra } = els;
  let tab = 'data';
  const thumbs = new Map();
  const subs = [];
  const on = (ev, cb) => { studio.on(ev, cb); subs.push([ev, cb]); };

  stageExtra.append(h('span', { class: 'hint', style: { margin: 0 } }, 'Edit the data on the right — the preview updates live.'));

  const cards = h('div', { class: 'cards' });
  const drawCards = () => {
    if (!lib.getData()) return;
    clear(cards);
    for (const t of lib.getTemplates()) {
      const th = h('div', { class: 'thumb' }, thumbs.has(t.name) ? '' : h('span', { class: 'ph' }, 'Rendering…'));
      if (thumbs.has(t.name)) th.innerHTML = thumbs.get(t.name);
      cards.append(h('button', { class: 'card' + (t.name === lib.getName() ? ' on' : ''), onclick: () => { lib.selectTemplate(t.name); drawCards(); drawRight(); } },
        th, h('div', { class: 'meta' }, h('b', null, t.title), h('span', null, t.description))));
      if (!thumbs.has(t.name)) setTimeout(() => {
        try { const svg = lib.templateSVG(t.name); thumbs.set(t.name, svg); th.innerHTML = svg; }
        catch (e) { th.textContent = 'preview failed'; }
      }, 30);
    }
  };
  left.append(h('div', { class: 'p-head' }, 'Templates'), cards);

  const body = h('div');
  const drawBody = () => {
    if (!lib.getData()) return;
    clear(body);
    const t = lib.getTemplate(lib.getName());
    if (tab === 'data') {
      body.append(h('div', { class: 'p-body' },
        h('p', { class: 'hint' }, `Every field of the “${t.title}” template. Changes render instantly; nothing is uploaded anywhere.`),
        dataForm(lib.getData(), () => lib.touch()),
        h('div', { class: 'btns' }, btn('Reset to sample data', () => { lib.resetData(); drawBody(); }, 'sm'))));
    } else if (tab === 'theme') {
      const names = Object.keys(t.themes || {});
      if (!names.length) { body.append(h('div', { class: 'p-body' }, h('p', { class: 'hint' }, 'This template has no themes.'))); return; }
      const cur = { ...t.themes[lib.getThemeName()], ...lib.getThemeOverrides() };
      body.append(section('Theme',
        h('div', { class: 'chips' }, names.map(n => h('button', { class: 'chip' + (n === lib.getThemeName() ? ' on' : ''), onclick: () => { lib.setTheme(n); drawBody(); } }, n))),
        h('div', { class: 'swatches' }, Object.keys(t.themes[lib.getThemeName()]).filter(k => /^#/.test(cur[k])).map(k =>
          h('label', null, colorInput(cur[k], (v) => { lib.setThemeOverride(k, v); }), k))),
        h('p', { class: 'hint' }, 'Tweak individual colours; they override the selected preset.'),
        h('div', { class: 'btns' }, btn('Reset colours', () => { lib.resetTheme(); drawBody(); }, 'sm'))));
    } else {
      body.append(exportPanel({ exporter: lib, extras: [
        btn('Edit this template’s code →', () => studio.go('code', lib.getTemplateContext())),
        btn('Open in Designer →', () => studio.go('designer', { ...lib.getTemplateContext(), force: true })),
        btn('Open as SVG →', () => studio.go('svg', { ...lib.getTemplateContext(), force: true })),
        btn('Copy data as JSON', async () => { await navigator.clipboard.writeText(JSON.stringify(lib.getData(), null, 2)); toast('Data copied'); })] }),
      h('div', { class: 'p-body' }, h('p', { class: 'hint' }, 'Tip: the same data object works in Node: ', h('code', null, `Folio.fromTemplate('${lib.getName()}', data)`), '.')));
    }
  };
  const drawRight = () => {
    if (!lib.getData()) return;
    const bar = tabs([['data', 'Data', 'database'], ['theme', 'Theme', 'palette'], ['export', 'Export', 'download']], tab, (id) => { tab = id; drawBody(); });
    clear(right); right.append(bar, body); drawBody();
  };
  drawRight();

  on('change', () => { drawCards(); drawRight(); });

  drawCards();
  return () => { for (const [ev, cb] of subs) studio.off(ev, cb); };
}
