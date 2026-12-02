// SVG UI for the example: SVG source editor + data/export tabs.
// Driven entirely by the headless SvgMode controller (studio.svg).
import { h, clear, tabs, btn, debounce, toast, download, pickFile, section } from './ui.js';
import { exportPanel } from './exportUI.js';

export function mountSvgUI(studio, els) {
  const svg = studio.svg;
  const { left, right, topActions, stageExtra } = els;
  const subs = [];
  const on = (ev, cb) => { studio.on(ev, cb); subs.push([ev, cb]); };

  const editor = h('textarea', { class: 'code', spellcheck: false, value: svg.getSource() || '' });
  const dataTa = h('textarea', { class: 'json-area', spellcheck: false, value: svg.getData() || '' });
  const msg = h('div', { class: 'hint' });
  editor.oninput = () => svg.setSource(editor.value);
  editor.onkeydown = (e) => { if (e.key === 'Tab') { e.preventDefault(); const s = editor.selectionStart; editor.setRangeText('  ', s, editor.selectionEnd, 'end'); editor.oninput(); } };
  dataTa.oninput = () => svg.setData(dataTa.value);

  left.append(h('div', { class: 'editor-wrap' },
    h('div', { class: 'editor-title' }, 'SVG source', h('span', { class: 'grow' }),
      h('button', { onclick: async () => { const r = await pickFile('.svg,image/svg+xml', 'text'); if (r) svg.loadFile(r.data, r.file.name.replace(/\.svg$/, '')); } }, 'Open .svg…'),
      h('button', { onclick: () => svg.loadMenu() }, 'Menu example'),
      h('button', { onclick: () => svg.loadBlank() }, 'Blank')),
    editor));
  const body = h('div');
  let t = 'data';
  const draw = () => {
    clear(body);
    if (t === 'data') body.append(section('Template data (JSON)',
      h('p', { class: 'hint' }, 'Bound into the SVG before conversion: ', h('code', null, '{{name}}'), ' ', h('code', null, '{{price | currency}}'), ' ', h('code', null, '{{#each items}}…{{/each}}'), ' ', h('code', null, '{{#if x}}…{{/if}}'), '.'), dataTa, msg,
      h('p', { class: 'hint' }, 'Text wraps with SVG 2 ', h('code', null, 'inline-size'), ' + CSS ', h('code', null, 'text-align'), ' / ', h('code', null, 'line-height'), '. Fonts: Lora, Poppins, Playfair Display, Cinzel, Great Vibes, Pinyon Script (or add your own in Designer › Fonts).')));
    else body.append(exportPanel({ exporter: svg, extras: [btn('Download SVG source', () => download(`${svg.getName()}.template.svg`, svg.getSvgSource(), 'image/svg+xml'))] }));
  };
  right.append(tabs([['data', 'Data'], ['export', 'Export']], 'data', (id) => { t = id; draw(); }), body);
  draw();

  on('change', () => {
    if (document.activeElement !== editor) editor.value = svg.getSource() || '';
    if (document.activeElement !== dataTa) dataTa.value = svg.getData() || '';
  });

  return () => { for (const [ev, cb] of subs) studio.off(ev, cb); };
}
