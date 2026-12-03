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
//   studio.on('selection', ({ ids, elements }) => …) // events: change
//     ({project} from the Designer, {template} from the Library,
//     {label} from Code/Spec), selection {ids, elements}, render
//     {page, pageCount, selection}, page {page, pageCount}, zoom {zoom},
//     view {view}, mode {mode}, history {canUndo, canRedo}, status
//     {text}, toast {message}, error {error}, elements {defs},
//     requestImage {id}, requestPaletteImage {def, x, y}
//     (payloads corrected to match what is actually emitted — P1-21)
//
// Options: { mode, project, starter, autosave, storageKey, elements,
//   fonts, on* }. `fonts` is an array of { family, bytes } (bytes: a
//   Uint8Array/ArrayBuffer, or a base64 string) preloaded into the font
//   registry before the first mode activates. `on*` callbacks are the
//   same events as studio.on, e.g. onChange, onError, onSelection.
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
import { initFonts, addCustomFont } from './engine.js';

// Public helpers for importers that define their own palette components:
// `compound` builds a multi-part component, `solid` makes a fill paint, and
// `filterElements` / `groupElements` / `BUILTIN_ELEMENTS` let an importer
// render or extend the palette. Re-exported here so the example (and any
// importer) only ever imports the public entry, never a core internal.
export { compound, filterElements, groupElements, matchElement, BUILTIN_ELEMENTS, ELEMENT_CATEGORIES } from './elements.js';
export { solid, newElement } from './model.js';
export { VERSION } from './version.js';
export { DOC_PRESETS, PRESET_NAMES, DEFAULT_PRESET, resolveDocOptions, FolioDocError } from './doc-options.js';
export { sanitizeSvg, svgNeedsSanitizing } from './sanitize.js';
export { validateImageFile, validateImageBlob, downscaleDataUrl, MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION } from './image-validation.js';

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
    // P1-21: an unknown mode used to be a silent no-op.
    if (!modes[id]) throw new Error(`go: unknown mode "${id}". Expected one of: ${Object.keys(modes).join(', ')}`);
    current?.deactivate?.();
    stage.removeOverlay(); stage.clearError(); stage.setView('design');
    current = modes[id];
    events.emit('mode', { mode: id });
    // P1-20: a mode's activate() may reject (e.g. a template fetch 404s
    // in Code mode) — surface it on the banner + 'error' instead of an
    // unhandled rejection with the mode already switched.
    try {
      const r = current.activate(payload);
      if (r && typeof r.catch === 'function') r.catch((e) => { stage.error(e); events.emit('error', { error: e }); });
    } catch (e) { stage.error(e); events.emit('error', { error: e }); }
  }

  try {
    await initFonts();
  } catch (e) {
    stage.setLoading('Could not load fonts. ' + e.message);
    throw e;
  }
  // P1-21: the documented `fonts` option used to be ignored entirely.
  // Each entry is { family, bytes } where bytes is a Uint8Array /
  // ArrayBuffer or a base64 string. A bad entry is reported, not fatal.
  for (const f of options.fonts || []) {
    try {
      if (!f || !f.family || !f.bytes) throw new Error('each fonts entry needs { family, bytes }');
      const bytes = typeof f.bytes === 'string'
        ? Uint8Array.from(atob(f.bytes.replace(/\s/g, '')), c => c.charCodeAt(0))
        : f.bytes;
      addCustomFont(f.family, bytes);
    } catch (e) { console.warn('createStudio: could not preload font', f?.family, e); }
  }
  // P1-21: the documented `on*` callbacks used to be ignored entirely.
  // onChange -> 'change', onError -> 'error', onSelection -> 'selection', …
  const KNOWN_EVENTS = ['change', 'selection', 'render', 'page', 'zoom', 'view', 'mode', 'history', 'status', 'toast', 'error', 'elements', 'requestImage', 'requestPaletteImage', 'conversion'];
  for (const [key, cb] of Object.entries(options)) {
    if (!key.startsWith('on') || typeof cb !== 'function') continue;
    const ev = key.slice(2);
    const name = ev.charAt(0).toLowerCase() + ev.slice(1);
    if (KNOWN_EVENTS.includes(name)) events.on(name, cb);
    else console.warn(`createStudio: unknown callback option "${key}" — known events: ${KNOWN_EVENTS.join(', ')}`);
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
