// Folio Studio — the sample studio UI, as an instantiable package.
// Mount it into any element:  const studio = await createStudio(document.getElementById('app'));
// It returns { ctx, go, modes, stage, root }. One studio per page is supported:
// the modes keep their state in module singletons and the last-used mode is
// remembered in localStorage, so two instances would share both.
import { $, h, clear, setDefaultRoot } from './ui.js';
import { initFonts } from './engine.js';
import { Stage } from './stage.js';
import { library } from './library.js';
import { designer } from './designer.js';
import { svgMode } from './svgmode.js';
import { codeMode } from './codemode.js';

export const modes = { library, designer, svg: svgMode, code: codeMode };

// The studio shell — the markup index.html used to carry inline, injected into
// the mount element by createStudio.
const SHELL = `
  <header class="topbar">
    <div class="brand"><span class="logo">F</span><b>Folio</b> Studio</div>
    <nav class="modes" id="modes"></nav>
    <div class="top-actions" id="topActions"></div>
  </header>
  <main class="studio">
    <aside class="panel left" id="left"></aside>
    <section class="stage">
      <div class="stage-bar">
        <div class="seg" id="viewToggle">
          <button data-view="design" class="on" title="Rendered by the Folio engine">Design</button>
          <button data-view="pdf" title="The actual PDF, in your browser's viewer">PDF</button>
        </div>
        <div class="pager" id="pager">
          <button id="prevPage" title="Previous page">‹</button>
          <span id="pageLabel">1 / 1</span>
          <button id="nextPage" title="Next page">›</button>
        </div>
        <div class="stage-extra" id="stageExtra"></div>
        <div class="zoom">
          <button id="zoomOut" title="Zoom out">−</button>
          <button id="zoomLabel" title="Reset to 100%">100%</button>
          <button id="zoomIn" title="Zoom in">+</button>
          <button id="zoomFit" title="Fit to window">Fit</button>
        </div>
      </div>
      <div class="viewport" id="viewport">
        <div class="scroll" id="scroll"><div class="paper" id="paper"><div class="paper-svg" id="paperSvg"></div></div></div>
        <iframe id="pdfFrame" class="pdf-frame" hidden title="PDF preview"></iframe>
        <div class="banner" id="banner" hidden></div>
        <div class="loading" id="loading">Loading fonts…</div>
      </div>
    </section>
    <aside class="panel right" id="right"></aside>
  </main>
  <footer class="status"><span id="status">Ready</span><span class="grow"></span><span id="statusRight"></span></footer>
  <div class="toast" id="toast" hidden></div>`;

export async function createStudio(mount, options = {}) {
  const root = typeof mount === 'string' ? document.querySelector(mount) : mount;
  if (!root) throw new Error('createStudio: mount element not found');
  root.innerHTML = SHELL;
  setDefaultRoot(root);

  const stage = new Stage(root);
  let current = null;
  const ctx = {
    stage, left: $('#left'), right: $('#right'), topActions: $('#topActions'), stageExtra: $('#stageExtra'),
    status: (s) => { $('#status').textContent = s; }, statusRight: (s) => { $('#statusRight').textContent = s; },
    go, leftWidth: (px) => { root.querySelector('.studio').style.gridTemplateColumns = `${px}px minmax(0, 1fr) 320px`; }
  };

  function go(id, payload) {
    if (!modes[id]) return;
    current?.leave?.(ctx);
    stage.removeOverlay(); stage.clearError(); stage.setView('design');
    stage.onPage = null; stage.onZoom = null; root.querySelector('.studio').style.gridTemplateColumns = '';
    for (const el of [ctx.left, ctx.right, ctx.topActions, ctx.stageExtra]) clear(el);
    current = modes[id];
    root.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === id));
    localStorage.setItem('folio-studio-mode', id);
    current.enter(ctx, payload);
  }

  try {
    await initFonts();
  } catch (e) {
    $('#loading').textContent = 'Could not load fonts. Serve this folder over http (node serve.js). ' + e.message;
    throw e;
  }
  $('#loading').hidden = true;
  const nav = $('#modes');
  for (const m of Object.values(modes)) nav.append(h('button', { 'data-mode': m.id, onclick: () => go(m.id) }, m.label));
  const saved = localStorage.getItem('folio-studio-mode');
  go(options.mode || (saved in modes ? saved : 'library'));

  return { ctx, go, modes, stage, root };
}
