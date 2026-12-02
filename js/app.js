// Folio Studio — headless builder core.
//
// Mount it into any element:  const studio = await createStudio(document.getElementById('stage'));
// The builder creates ONLY the stage viewport inside that container — the
// paper, the PDF view, the selection overlay and the loading/error covers.
// It injects no top bar, no panels, no mode nav, no status bar, no toast:
// the importer builds their own UI and drives the studio through the API
// below, Google Maps style. State is instance-scoped, so several studios can
// live on one page.
//
//   studio.go('designer')                 // switch mode: library | designer | svg | code | spec
//   studio.designer.addElement('text')    // designer operations
//   studio.library.selectTemplate('invoice')
//   studio.stage.setZoom(1.5)             // stage operations
//   studio.on('selection', ({ ids }) => …) // events: change, selection, render,
//                                          // page, zoom, view, mode, history,
//                                          // status, toast, error, requestImage
//
// Options: { mode, project, starter, autosave, storageKey, elements, on* }.
// Persistence is opt-in: pass autosave: true to restore + autosave the current
// designer project in localStorage (default key 'folio-studio-project').
// `elements` is an array of element defs (see js/elements.js) registered on
// the Designer — custom palette components the importer adds programmatically.
import { Stage } from './stage.js';
import { Designer } from './designer.js';
import { Library } from './library.js';
import { SvgMode } from './svgmode.js';
import { CodeMode } from './codemode.js';
import { SpecMode } from './specmode.js';
import { initFonts } from './engine.js';

// Public helpers for importers that define their own palette components:
// `compound` builds a multi-part component, `solid` makes a fill paint, and
// `filterElements` / `groupElements` / `BUILTIN_ELEMENTS` let an importer
// render or extend the palette. Re-exported here so the example (and any
// importer) only ever imports the public entry, never a core internal.
export { compound, filterElements, groupElements, matchElement, BUILTIN_ELEMENTS, ELEMENT_CATEGORIES } from './elements.js';
export { solid, newElement } from './model.js';

function createEmitter() {
  const map = new Map();
  return {
    on(event, cb) {
      if (!map.has(event)) map.set(event, new Set());
      map.get(event).add(cb);
    },
    off(event, cb) {
      map.get(event)?.delete(cb);
    },
    emit(event, payload) {
      for (const cb of map.get(event) || []) {
        try { cb(payload); } catch (e) { console.error(e); }
      }
    }
  };
}

export async function createStudio(container, options = {}) {
  const root = typeof container === 'string' ? document.querySelector(container) : container;
  if (!root) throw new Error('createStudio: container element not found');
  const events = createEmitter();
  const stage = new Stage(root, (ev, payload) => events.emit(ev, payload));
  const ctx = { stage, events, options };
  const designer = new Designer(ctx);
  // Custom palette components, registered on the Designer right after it is
  // created (built-in defs are already seeded by the Designer itself).
  for (const def of options.elements || []) designer.registerElement(def);
  const library = new Library(ctx);
  const svg = new SvgMode(ctx);
  const code = new CodeMode(ctx);
  ctx.designer = designer; // SpecMode reads the Designer's current project
  const spec = new SpecMode(ctx);
  const modes = { library, designer, svg, code, spec };

  let current = null;
  function go(id, payload) {
    if (!modes[id]) return;
    current?.deactivate?.();
    stage.removeOverlay(); stage.clearError(); stage.setView('design');
    current = modes[id];
    events.emit('mode', { mode: id });
    current.activate(payload);
  }

  try {
    await initFonts();
  } catch (e) {
    stage.setLoading('Could not load fonts. ' + e.message);
    throw e;
  }
  stage.setLoading(null);
  go(options.mode || 'library');

  const studio = {
    stage, designer, library, svg, code, spec, modes, go,
    get mode() { return current?.id || null; },
    on: (ev, cb) => events.on(ev, cb),
    off: (ev, cb) => events.off(ev, cb),
    destroy() {
      current?.deactivate?.();
      stage.destroy();
    }
  };
  return studio;
}
