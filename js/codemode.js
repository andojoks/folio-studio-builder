// Code mode: edit a template module (any library template, or generated from the Designer) and run it live.
import { h, clear, tabs, btn, debounce, toast, download, section, selectInput } from './ui.js';
import { Folio, registry } from './engine.js';
import { exportPanel } from './exports.js';

const SKELETON = `// A Folio template: export default { title, description, sample, docOptions, render }
export default {
  title: 'My template',
  description: 'Starts here',
  docOptions: { size: 'A5', margin: 40 },
  sample: { heading: 'Hello from code', items: ['Fonts', 'Gradients', 'Layers'] },
  render(doc, d, options = {}) {
    const p = doc.addPage({ background: '#fffbeb' });
    const b = p.box;
    p.rect(0, 0, p.width, 110, { fill: p.linearGradient(['#b45309', '#f59e0b'], { angle: 120 }) });
    p.text(d.heading, b.x, 70, { font: 'Playfair Display', size: 34, bold: true, color: '#fff' });
    let y = 150;
    for (const item of d.items) {
      p.circle(b.x + 6, y - 5, 5, { fill: '#b45309' });
      p.text(item, b.x + 22, y, { size: 16, font: 'Lora' });
      y += 30;
    }
  }
};
`;
const state = { source: null, label: 'skeleton', data: '{}', options: '{}', doc: null, def: null };
const TEMPLATE_BASE = new URL('../vendor/folio-studio-js/templates/', import.meta.url).href;
const rewrite = (src) => src.replace(/from\s+['"]\.\/([\w-]+\.js)['"]/g, (m, f) => `from '${TEMPLATE_BASE}${f}'`);

async function importDef(src) {
  const url = URL.createObjectURL(new Blob([rewrite(src)], { type: 'text/javascript' }));
  try {
    const mod = await import(url);
    if (!mod.default || typeof mod.default.render !== 'function') throw new Error('The module must `export default { …, render(doc, data, options) { … } }`');
    return mod.default;
  } finally { URL.revokeObjectURL(url); }
}

export const codeMode = {
  id: 'code', label: 'Code',
  async enter(ctx, payload) {
    const { stage } = ctx;
    ctx.leftWidth(560);
    const editor = h('textarea', { class: 'code', spellcheck: false });
    const dataTa = h('textarea', { class: 'json-area', spellcheck: false });
    const optTa = h('textarea', { class: 'json-area', spellcheck: false, style: { minHeight: '110px' } });
    const msg = h('div', { class: 'hint' });
    const names = Folio.templates.map(t => t.name);
    const sel = selectInput('', [['', 'Load a library template…'], ...names.map(n => [n, n])], async (n) => { if (n) await load({ template: n }); sel.value = ''; });

    const parse = (txt, what) => { try { return JSON.parse(txt || '{}'); } catch (e) { throw new Error(`${what} JSON: ${e.message}`); } };
    const run = async () => {
      try {
        const def = await importDef(editor.value); state.def = def;
        const data = { ...(def.sample || {}), ...parse(dataTa.value, 'Data') }, options = parse(optTa.value, 'Options');
        const doc = new Folio({ ...(def.docOptions || {}), fontRegistry: registry, ...options });
        def.render(doc, data, options);
        state.doc = doc; stage.show(doc); msg.textContent = ''; ctx.status(`${def.title || 'template'} · ${doc.pages.length} page(s) · ran OK`);
      } catch (e) { stage.error(e); ctx.status('Error — see banner'); }
    };
    const rerun = debounce(run, 500);
    editor.oninput = () => { state.source = editor.value; rerun(); };
    dataTa.oninput = () => { state.data = dataTa.value; rerun(); }; optTa.oninput = () => { state.options = optTa.value; rerun(); };
    editor.onkeydown = (e) => {
      if (e.key === 'Tab') { e.preventDefault(); editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end'); editor.oninput(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
    };
    async function load(p) {
      if (p.template) {
        const r = await fetch(`${TEMPLATE_BASE}${p.template}.js`); state.source = await r.text(); state.label = p.template;
        const def = await importDef(state.source);
        state.data = JSON.stringify(p.data || def.sample || {}, null, 2); state.options = JSON.stringify(p.theme ? { theme: p.theme } : {}, null, 2);
      } else { state.source = p.source; state.label = p.label || 'custom'; state.data = JSON.stringify(p.data || {}, null, 2); state.options = '{}'; }
      editor.value = state.source; dataTa.value = state.data; optTa.value = state.options;
      await run(); stage.fit();
    }
    ctx.left.append(h('div', { class: 'editor-wrap' },
      h('div', { class: 'editor-title' }, h('span', { id: 'codeLabel' }, 'Template module'), h('span', { class: 'grow' }), h('span', { style: { width: '210px' } }, sel),
        h('button', { onclick: () => load({ source: SKELETON, label: 'skeleton' }) }, 'New'), h('button', { onclick: run, title: 'Ctrl+Enter' }, '▶ Run')),
      editor));
    const body = h('div'); let t = 'data';
    const draw = () => {
      clear(body);
      if (t === 'data') body.append(section('Data (merged over `sample`)', dataTa, msg, h('p', { class: 'hint' }, 'Options JSON is passed as the 3rd argument to render, e.g. ', h('code', null, '{ "theme": "emerald" }'), '.'), h('div', { class: 'sub' }, 'Options'), optTa));
      else body.append(exportPanel({ getDoc: () => state.doc, getName: () => state.def?.title || state.label, getPage: () => stage.page,
        extras: [btn('Download template .js', () => download(`${state.label}.js`, editor.value, 'text/javascript'))] }));
    };
    ctx.right.append(tabs([['data', 'Data'], ['export', 'Export']], 'data', (id) => { t = id; draw(); }), body);
    draw();
    if (payload?.template || payload?.source) await load(payload);
    else if (state.source) { editor.value = state.source; dataTa.value = state.data; optTa.value = state.options; await run(); stage.fit(); }
    else await load({ template: 'certificate' });
  },
  leave() {}
};
