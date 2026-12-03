// Spec UI for the example: designer project JSON editor + export tab.
// Driven entirely by the headless SpecMode controller (studio.spec).
import { h, clear, btn, toast, download, section, ic } from './ui.js';
import { exportPanel } from './exportUI.js';

export function mountSpecUI(studio, els) {
  const spec = studio.spec;
  const { left, right, topActions, stageExtra } = els;
  const subs = [];
  const on = (ev, cb) => { studio.on(ev, cb); subs.push([ev, cb]); };

  const editor = h('textarea', { class: 'code', spellcheck: false, value: spec.getSource() || '', 'aria-label': 'Spec JSON editor' });
  const msg = h('div', { class: 'hint' });
  editor.oninput = () => spec.setSource(editor.value);
  editor.onkeydown = (e) => {
    if (e.key === 'Tab') { e.preventDefault(); editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end'); editor.oninput(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); spec.run(); }
  };

  left.append(h('div', { class: 'editor-wrap' },
    h('div', { class: 'editor-title' }, h('span', { id: 'specLabel' }, 'Spec — designer project JSON'), h('span', { class: 'grow' }),
      h('button', { onclick: () => { try { spec.applyToDesigner(); studio.go('designer'); } catch (err) { msg.textContent = err.message; } }, title: 'Load this spec into the Designer tab' }, ic('designer'), 'Apply to Designer'),
      h('button', { onclick: () => spec.run(), title: 'Ctrl+Enter' }, ic('play'), 'Run')),
    editor,
    h('p', { class: 'hint' }, 'This is the designer project JSON — the same spec the PHP port\u2019s Spec::buildDoc consumes. Edit it and Run to preview it here, or Apply to Designer to push it into the Designer tab.'),
    msg));
  const body = h('div');
  const draw = () => {
    clear(body);
    body.append(exportPanel({ exporter: spec, extras: [btn('Download spec .json', () => download(`${spec.getName()}.json`, spec.getSource() || '{}', 'application/json'))] }));
  };
  right.append(section('Export', body));
  draw();

  on('change', () => {
    if (document.activeElement !== editor) editor.value = spec.getSource() || '';
  });

  return () => { for (const [ev, cb] of subs) studio.off(ev, cb); };
}
