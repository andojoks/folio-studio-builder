// Code UI for the example: template module editor + data/export tabs.
// Driven entirely by the headless CodeMode controller (studio.code).
import { h, clear, tabs, btn, debounce, toast, download, section, selectInput, jsonDataForm } from './ui.js';
import { exportPanel } from './exportUI.js';
import { assetFormOpts } from './assets.js';

export function mountCodeUI(studio, els) {
  const code = studio.code;
  const { left, right, topActions, stageExtra } = els;
  const subs = [];
  const on = (ev, cb) => { studio.on(ev, cb); subs.push([ev, cb]); };

  const editor = h('textarea', { class: 'code', spellcheck: false, value: code.getSource() || '' });
  const optTa = h('textarea', { class: 'json-area', spellcheck: false, value: code.getOptions() || '{}', style: { minHeight: '110px' } });
  const msg = h('div', { class: 'hint' });
  editor.oninput = () => code.setSource(editor.value);
  optTa.oninput = () => code.setOptions(optTa.value);
  editor.onkeydown = (e) => {
    if (e.key === 'Tab') { e.preventDefault(); editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end'); editor.oninput(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); code.run(); }
  };
  const sel = selectInput('', [['', 'Load a library template…'], ...code.getTemplates().map(n => [n, n])], async (n) => { if (n) await code.loadTemplate(n); sel.value = ''; });

  left.append(h('div', { class: 'editor-wrap' },
    h('div', { class: 'editor-title' }, h('span', { id: 'codeLabel' }, 'Template module'), h('span', { class: 'grow' }), h('span', { style: { width: '210px' } }, sel),
      h('button', { onclick: () => code.loadSkeleton() }, 'New'), h('button', { onclick: () => code.run(), title: 'Ctrl+Enter' }, '▶ Run')),
    editor));
  const body = h('div');
  let t = 'data';
  const draw = () => {
    clear(body);
    if (t === 'data') body.append(section('Data (merged over `sample`)',
      // Data as labelled inputs, not raw JSON.
      jsonDataForm(code.getData(), (obj) => code.setData(obj), undefined, assetFormOpts(studio)),
      msg,
      h('p', { class: 'hint' }, 'Options JSON is passed as the 3rd argument to render, e.g. ', h('code', null, '{ "theme": "emerald" }'), '.'), h('div', { class: 'sub' }, 'Options'), optTa));
    else body.append(exportPanel({ exporter: code, extras: [btn('Download template .js', () => download(`${code.getLabel()}.js`, code.getTemplateSource(), 'text/javascript'))] }));
  };
  right.append(tabs([['data', 'Data', 'database'], ['export', 'Export', 'download']], 'data', (id) => { t = id; draw(); }), body);
  draw();

  let lastData = code.getData();
  on('change', () => {
    if (document.activeElement !== editor) editor.value = code.getSource() || '';
    if (document.activeElement !== optTa) optTa.value = code.getOptions() || '{}';
    // Rebuild the data form only when the data changed from elsewhere
    // (loading a template) — never while the user is typing in it.
    const cur = code.getData();
    if (t === 'data' && cur !== lastData && !body.contains(document.activeElement)) draw();
    lastData = cur;
  });

  return () => { for (const [ev, cb] of subs) studio.off(ev, cb); };
}
