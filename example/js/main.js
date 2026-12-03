// Folio Studio — example app. This is the whole studio UI, built ONLY on the
// public headless API: createStudio() + the studio object it returns. It
// imports nothing from the core internals (no js/designer.js, no js/stage.js…).
// The shell markup lives in index.html; this file wires it up.
import { createStudio } from '../../js/app.js';
import { $, h, clear, toast, tabs, ic } from './ui.js';
import { mountDesignerUI } from './designerUI.js';
import { mountLibraryUI } from './libraryUI.js';
import { mountSvgUI } from './svgUI.js';
import { mountCodeUI } from './codeUI.js';
import { mountSpecUI } from './specUI.js';
import { CUSTOM_ELEMENTS } from './customElements.js';

const MODE_UI = { designer: mountDesignerUI, library: mountLibraryUI, svg: mountSvgUI, code: mountCodeUI, spec: mountSpecUI };
const MODE_ICON = { library: 'library', designer: 'designer', svg: 'svg', code: 'code', spec: 'spec' };

const studioEl = $('#studioGrid');   // the .studio grid: per-mode left widths go here
const left = $('#left'), right = $('#right'), topActions = $('#topActions'), stageExtra = $('#stageExtra');
const rail = $('#rail'), mobileNav = $('#mobileNav'), backdrop = $('#backdrop');
const savedMode = localStorage.getItem('folio-studio-mode');

const studio = await createStudio('#viewportHost', {
  mode: savedMode && MODE_UI[savedMode] ? savedMode : 'library',
  autosave: true,
  storageKey: 'folio-studio-project',
  // Custom palette components (school themed) — registered on the Designer
  // through the public `elements` option; they appear in the Designer's
  // Elements tab under "School", searchable like the built-ins.
  elements: CUSTOM_ELEMENTS
});

// ---- drawers (mobile): the side panels slide over the stage ----
// The shell ids are looked up defensively: a stale cached page (old
// index.html) must not kill the whole app — the stage still renders and the
// user can hard-refresh. The ?v= cache-buster in index.html is what normally
// prevents a stale shell.
const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
function openDrawer(which) {
  if (!isMobile()) return;
  left.classList.toggle('open', which === 'left');
  right.classList.toggle('open', which === 'right');
  if (backdrop) backdrop.hidden = which == null;
}
function closeDrawers() { openDrawer(null); }
if (backdrop) backdrop.onclick = closeDrawers;
// P1-27: Esc closes the mobile drawers (and returns focus to the toggle
// that opened them is left to the browser — the drawers are not modal).
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (left.classList.contains('open') || right.classList.contains('open'))) closeDrawers();
});
const toggleLeft = $('#toggleLeft'), toggleRight = $('#toggleRight');
function syncToggleState() {
  if (toggleLeft) { toggleLeft.classList.toggle('off', studioEl.classList.contains('hide-left')); toggleLeft.setAttribute('aria-expanded', String(!studioEl.classList.contains('hide-left'))); toggleLeft.setAttribute('aria-pressed', String(!studioEl.classList.contains('hide-left'))); }
  if (toggleRight) { toggleRight.classList.toggle('off', studioEl.classList.contains('hide-right')); toggleRight.setAttribute('aria-expanded', String(!studioEl.classList.contains('hide-right'))); toggleRight.setAttribute('aria-pressed', String(!studioEl.classList.contains('hide-right'))); }
}
/** The top-bar panel toggles: on mobile they open the slide-over drawer,
 *  on desktop they collapse / show the panel (hide-left / hide-right). */
function togglePanel(which) {
  const panel = which === 'left' ? left : right;
  if (isMobile()) { openDrawer(panel.classList.contains('open') ? null : which); return; }
  studioEl.classList.toggle(which === 'left' ? 'hide-left' : 'hide-right');
  syncToggleState();
}
if (toggleLeft) { toggleLeft.append(ic('panelLeft')); toggleLeft.setAttribute('aria-label', 'Toggle left panel'); toggleLeft.onclick = () => togglePanel('left'); }
if (toggleRight) { toggleRight.append(ic('panelRight')); toggleRight.setAttribute('aria-label', 'Toggle right panel'); toggleRight.onclick = () => togglePanel('right'); }

// ---- draggable panel widths (desktop) ----
// A thin handle on the inner border of each side panel; dragging it sets
// --left-w / --right-w on the .studio grid for the session (which overrides
// the mode-specific widths, e.g. code 560px / svg 520px, until the page is
// reloaded). The handle is hidden while its panel is collapsed (CSS) and
// dragging never un-collapses a panel. Mobile panels are slide-over drawers
// and get no handles.
function makeDragHandle(side) {
  const panelEl = side === 'left' ? left : right;
  const varName = side === 'left' ? '--left-w' : '--right-w';
  const [lo, hi] = side === 'left' ? [220, 560] : [240, 520];
  const collapsedClass = side === 'left' ? 'hide-left' : 'hide-right';
  const handle = h('div', { class: `drag-handle ${side}`, title: side === 'left' ? 'Drag to resize the left panel' : 'Drag to resize the right panel',
    role: 'slider', tabindex: '0', 'aria-label': side === 'left' ? 'Resize left panel' : 'Resize right panel', 'aria-valuemin': lo, 'aria-valuemax': hi, 'aria-valuenow': side === 'left' ? 320 : 340 });
  // P1-27: the handle is keyboard-operable — ArrowLeft/Right resize by
  // 20 px (the drag itself is mouse-only, and there was no alternative).
  handle.addEventListener('keydown', (e) => {
    if (isMobile() || studioEl.classList.contains(collapsedClass)) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const dir = side === 'left' ? 1 : -1;
    const cur = panelEl.getBoundingClientRect().width;
    const next = Math.min(hi, Math.max(lo, cur + (e.key === 'ArrowRight' ? dir : -dir) * 20));
    studioEl.style.setProperty(varName, next + 'px');
    handle.setAttribute('aria-valuenow', String(Math.round(next)));
  });
  handle.addEventListener('pointerdown', (e) => {
    if (isMobile()) return;
    if (studioEl.classList.contains(collapsedClass)) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelEl.getBoundingClientRect().width;
    const onMove = (ev) => {
      const dx = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
      studioEl.style.setProperty(varName, Math.min(hi, Math.max(lo, startW + dx)) + 'px');
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      handle.removeEventListener('lostpointercapture', onUp);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
    handle.addEventListener('lostpointercapture', onUp);
    try { handle.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
  });
  return handle;
}
studioEl.append(makeDragHandle('left'), makeDragHandle('right'));

// ---- mode nav: the side rail (desktop) and the bottom nav (mobile) ----
function goMode(id) {
  studio.go(id, id === 'library' ? undefined : studio.library.getTemplateContext());
  if (isMobile()) openDrawer('left');
}
const railTabs = tabs(
  Object.entries(studio.modes).map(([id, m]) => [id, m.label, MODE_ICON[id]]),
  studio.mode, goMode, { vertical: true, className: 'rail-tabs' });
if (rail) rail.append(railTabs);
if (mobileNav) for (const [id, m] of Object.entries(studio.modes)) {
  mobileNav.append(h('button', { 'data-mode': id, onclick: () => goMode(id) }, ic(MODE_ICON[id]), h('span', null, m.label)));
}
function syncModeNav(id) {
  if (rail) rail.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
  if (mobileNav) mobileNav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === id));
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
function syncDocName() {
  let name = '';
  try {
    if (studio.mode === 'library') name = studio.library.getTemplate(studio.library.getName())?.title || 'Library';
    else if (studio.mode === 'designer') name = studio.designer.name || 'Untitled design';
    else if (studio.mode === 'svg') name = studio.svg.getName() || 'SVG';
    else if (studio.mode === 'code') name = studio.code.getName() || 'Template';
    else if (studio.mode === 'spec') name = studio.spec.getName() || 'Spec';
  } catch { name = ''; }
  $('#docName') && ($('#docName').textContent = name || studio.modes[studio.mode]?.label || studio.mode);
}
function mountMode(id) {
  if (unmount) { unmount(); unmount = null; }
  for (const el of [left, right, topActions, stageExtra]) clear(el);
  studioEl.dataset.mode = id;   // the wide-editor left widths live in CSS
  const mount = MODE_UI[id];
  if (mount) unmount = mount(studio, { left, right, topActions, stageExtra }) || null;
  syncModeNav(id);
  localStorage.setItem('folio-studio-mode', id);
  syncDocName();
}

// ---- studio events -> shell ----
studio.on('mode', ({ mode }) => mountMode(mode));
studio.on('change', () => syncDocName());
studio.on('error', ({ error }) => { const msg = error?.message || String(error); toast('Error: ' + msg, 4000); });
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
