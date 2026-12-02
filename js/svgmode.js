// SVG mode: paste or open SVG markup with {{placeholders}}, bind JSON data, preview live, export PDF/SVG.
import { h, clear, tabs, btn, debounce, toast, download, pickFile, section } from './ui.js';
import { Folio, registry } from './engine.js';
import { exportPanel } from './exports.js';

const BLANK = `<svg xmlns="http://www.w3.org/2000/svg" width="595" height="420" viewBox="0 0 595 420" font-family="Poppins">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#312e81"/><stop offset="1" stop-color="#7c3aed"/>
    </linearGradient>
  </defs>
  <rect width="595" height="420" fill="url(#bg)"/>
  <text x="297.5" y="130" text-anchor="middle" font-family="Playfair Display" font-size="44" font-weight="700" fill="#fff">{{title}}</text>
  <text x="60" y="210" inline-size="475" text-align="center" font-family="Lora" font-size="18" line-height="1.5" fill="#e0e7ff">{{body}}</text>
  {{#each tags}}
  <rect x="{{x}}" y="340" width="100" height="30" rx="15" fill="#fff" fill-opacity="0.18"/>
  <text x="{{cx}}" y="360" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">{{label | upper}}</text>
  {{/each}}
</svg>`;
const BLANK_DATA = { title: 'Hello, Folio', body: 'This is plain SVG. Text wraps inside inline-size, placeholders come from the Data tab, and the same markup converts straight to PDF.',
  tags: [{ x: 120, cx: 170, label: 'svg' }, { x: 247, cx: 297, label: 'pdf' }, { x: 375, cx: 425, label: 'json' }] };
const MENU_DATA = {
  restaurant: 'Maison Baobab', tagline: 'Contemporary African kitchen', footer: 'Please inform us of any allergies · Prices include tax',
  sections: [{ title: 'Starters', y: 230, ly: 240 }, { title: 'Mains', y: 450, ly: 460 }],
  items: [{ name: 'Ndolé Croquettes', price: 8.5, y: 276, dy: 294, desc: 'Crisp bitterleaf and peanut croquettes with a smoked pepper aioli.' },
    { name: 'Grilled Plantain Salad', price: 7, y: 340, dy: 358, desc: 'Charred plantain, avocado, pickled onion and a lime–ginger dressing, finished with toasted pumpkin seeds.' },
    { name: 'Braised Goat Pepper Soup', price: 9.5, y: 404, dy: 422, desc: 'Slow-cooked goat in a fragrant spice broth.' },
    { name: 'Poulet DG', price: 18, y: 496, dy: 514, desc: 'Free-range chicken sautéed with ripe plantain, carrots and green beans in a savoury tomato sauce.' },
    { name: 'Suya-Spiced Lamb Chops', price: 24, y: 560, dy: 578, desc: 'Marinated in yaji spice, flame-grilled and served with jollof rice and kachumbari.' }] };

const state = { src: null, data: null, name: 'svg-design', doc: null };

export const svgMode = {
  id: 'svg', label: 'SVG',
  async enter(ctx) {
    const { stage } = ctx;
    ctx.leftWidth(520);
    if (state.src === null) { state.src = BLANK; state.data = JSON.stringify(BLANK_DATA, null, 2); }
    const editor = h('textarea', { class: 'code', spellcheck: false, value: state.src });
    const dataTa = h('textarea', { class: 'json-area', spellcheck: false, value: state.data });
    const msg = h('div', { class: 'hint' });
    const run = () => {
      try {
        let data = {}; try { data = JSON.parse(state.data || '{}'); msg.textContent = 'Data: valid JSON'; msg.style.color = ''; } catch (e) { msg.textContent = 'Data: ' + e.message; msg.style.color = '#dc2626'; }
        state.doc = Folio.fromSVG(state.src, data, { fontRegistry: registry, title: state.name });
        stage.show(state.doc); ctx.status('SVG template · ' + (state.src.length / 1024).toFixed(1) + ' KB source');
      } catch (e) { stage.error(e); }
    };
    const rerun = debounce(run, 250);
    editor.oninput = () => { state.src = editor.value; rerun(); };
    editor.onkeydown = (e) => { if (e.key === 'Tab') { e.preventDefault(); const s = editor.selectionStart; editor.setRangeText('  ', s, editor.selectionEnd, 'end'); editor.oninput(); } };
    dataTa.oninput = () => { state.data = dataTa.value; rerun(); };
    const load = (src, data, name) => { state.src = src; state.data = JSON.stringify(data, null, 2); state.name = name; editor.value = state.src; dataTa.value = state.data; run(); stage.fit(); };
    ctx.left.append(h('div', { class: 'editor-wrap' },
      h('div', { class: 'editor-title' }, 'SVG source', h('span', { class: 'grow' }),
        h('button', { onclick: async () => { const r = await pickFile('.svg,image/svg+xml', 'text'); if (r) load(r.data, JSON.parse(state.data || '{}'), r.file.name.replace(/\.svg$/, '')); } }, 'Open .svg…'),
        h('button', { onclick: async () => { const t = await (await fetch(new URL('../assets/menu.svg', import.meta.url))).text(); load(t, MENU_DATA, 'menu'); } }, 'Menu example'),
        h('button', { onclick: () => load(BLANK, BLANK_DATA, 'svg-design') }, 'Blank')),
      editor));
    const body = h('div');
    let t = 'data';
    const draw = () => {
      clear(body);
      if (t === 'data') body.append(section('Template data (JSON)',
        h('p', { class: 'hint' }, 'Bound into the SVG before conversion: ', h('code', null, '{{name}}'), ' ', h('code', null, '{{price | currency}}'), ' ', h('code', null, '{{#each items}}…{{/each}}'), ' ', h('code', null, '{{#if x}}…{{/if}}'), '.'), dataTa, msg,
        h('p', { class: 'hint' }, 'Text wraps with SVG 2 ', h('code', null, 'inline-size'), ' + CSS ', h('code', null, 'text-align'), ' / ', h('code', null, 'line-height'), '. Fonts: Lora, Poppins, Playfair Display, Cinzel, Great Vibes, Pinyon Script (or add your own in Designer › Fonts).')));
      else body.append(exportPanel({ getDoc: () => state.doc || Folio.fromSVG(state.src, JSON.parse(state.data || '{}'), { fontRegistry: registry }), getName: () => state.name, getPage: () => 0,
        extras: [btn('Download SVG source', () => download(`${state.name}.template.svg`, state.src, 'image/svg+xml'))] }));
    };
    ctx.right.append(tabs([['data', 'Data'], ['export', 'Export']], 'data', (id) => { t = id; draw(); }), body);
    draw(); run(); stage.fit();
  },
  leave() {}
};
