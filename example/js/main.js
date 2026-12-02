// Folio Studio — example app. This is the whole studio UI, built ONLY on the
// public headless API: createStudio() + the studio object it returns. It
// imports nothing from the core internals (no js/designer.js, no js/stage.js…).
// The shell markup lives in index.html; this file wires it up.
import { createStudio } from '../../js/app.js';
import { $, h, clear, toast } from './ui.js';
import { mountDesignerUI } from './designerUI.js';
import { mountLibraryUI } from './libraryUI.js';
import { mountSvgUI } from './svgUI.js';
import { mountCodeUI } from './codeUI.js';
import { mountSpecUI } from './specUI.js';

const MODE_UI = { designer: mountDesignerUI, library: mountLibraryUI, svg: mountSvgUI, code: mountCodeUI, spec: mountSpecUI };
const LEFT_WIDTH = { code: '560px minmax(0, 1fr) 320px', spec: '560px minmax(0, 1fr) 320px', svg: '520px minmax(0, 1fr) 320px' };

const studioEl = $('#studioGrid');   // the .studio grid: per-mode left widths go here
const left = $('#left'), right = $('#right'), topActions = $('#topActions'), stageExtra = $('#stageExtra');
const savedMode = localStorage.getItem('folio-studio-mode');

const studio = await createStudio('#viewportHost', {
  mode: savedMode && MODE_UI[savedMode] ? savedMode : 'library',
  autosave: true,
  storageKey: 'folio-studio-project'
});

// ---- mode nav ----
const nav = $('#modes');
for (const [id, m] of Object.entries(studio.modes)) {
  nav.append(h('button', { 'data-mode': id, onclick: () => studio.go(id, id === 'library' ? undefined : studio.library.getTemplateContext()) }, m.label));
}

// ---- stage bar ----
$('#viewToggle').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) studio.stage.setView(b.dataset.view);
});
$('#prevPage').onclick = () => studio.stage.setPage(studio.stage.page - 1);
$('#nextPage').onclick = () => studio.stage.setPage(studio.stage.page + 1);
$('#zoomOut').onclick = () => studio.stage.setZoom(studio.stage.zoom / 1.2);
$('#zoomIn').onclick = () => studio.stage.setZoom(studio.stage.zoom * 1.2);
$('#zoomLabel').onclick = () => studio.stage.setZoom(1);
$('#zoomFit').onclick = () => studio.stage.fit();

// ---- per-mode UI ----
let unmount = null;
function mountMode(id) {
  if (unmount) { unmount(); unmount = null; }
  for (const el of [left, right, topActions, stageExtra]) clear(el);
  studioEl.style.gridTemplateColumns = LEFT_WIDTH[id] || '';
  const mount = MODE_UI[id];
  if (mount) unmount = mount(studio, { left, right, topActions, stageExtra }) || null;
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === id));
  localStorage.setItem('folio-studio-mode', id);
}

// ---- studio events -> shell ----
studio.on('mode', ({ mode }) => mountMode(mode));
studio.on('page', ({ page, pageCount }) => { $('#pageLabel').textContent = `${page + 1} / ${pageCount}`; });
studio.on('zoom', ({ zoom }) => { $('#zoomLabel').textContent = Math.round(zoom * 100) + '%'; });
studio.on('view', ({ view }) => {
  document.querySelectorAll('#viewToggle button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
});
studio.on('status', ({ text }) => { $('#status').textContent = text; });
studio.on('toast', ({ message }) => toast(message));

mountMode(studio.mode);
$('#pageLabel').textContent = `${studio.stage.page + 1} / ${studio.stage.pageCount}`;
$('#zoomLabel').textContent = Math.round(studio.stage.zoom * 100) + '%';
