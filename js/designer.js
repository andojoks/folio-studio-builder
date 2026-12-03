// Designer mode: a visual editor on top of the Folio engine. The canvas shows
// Folio's own render; a transparent SVG overlay provides selection, handles,
// guides and inline text editing.
//
// Headless: the Designer is an instance-bound controller. It owns the project,
// history, selection and all pointer/keyboard interaction on the stage — but it
// renders NO panels. The importer builds the palette, layers, inspector and
// export UI from the getters below and the events ('change', 'selection',
// 'render', 'history', 'status', 'toast', 'error', 'requestImage',
// 'requestPaletteImage'). All data the importer
// needs to hand in (images, fonts, files) arrives as values, never dialogs.
import { registry, addCustomFont, fontFamilies, fontWeights } from './engine.js';
import { buildDoc, newElement, newPage, newProject, PAGE_PRESETS, solid, polyPoints } from './model.js';
import { BUILTIN_ELEMENTS } from './elements.js';
import { toTemplateModule, toSvgTemplates } from './codegen.js';
import { STARTERS } from './starters.js';
import { convertTemplate } from './template-import.js';
import { summarizeConversionStats, validateProjectShape } from './doc-options.js';
import { pdfBytes, svgBytes, svgsBytes, pngBytes, slugify } from './export.js';
import { debounce, clone, uid, templateKey } from './util.js';
import { validateImageFile, downscaleDataUrl } from './image-validation.js';
import { toBase64, fromBase64 } from '@andojoks/folio-studio-js';

const SVGNS = 'http://www.w3.org/2000/svg';
const ACCENT = '#4f46e5', GUIDE = '#ec4899';
const round = (n, d = 2) => +(+n).toFixed(d);
const rad = (d) => d * Math.PI / 180;

const S = (tag, attrs, parent) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  parent?.append(el);
  return el;
};
const HPOS = { nw: [0, 0], n: [.5, 0], ne: [1, 0], e: [1, .5], se: [1, 1], s: [.5, 1], sw: [0, 1], w: [0, .5] };
const HCUR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', rot: 'grab' };
const handleSpec = (e) => (e.type === 'text' || e.type === 'line') ? ['w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export class Designer {
  id = 'designer';
  label = 'Designer';

  constructor(ctx) {
    this.stage = ctx.stage;
    this.events = ctx.events;
    this.options = ctx.options || {};
    this.P = null; this.pageIdx = 0; this.sel = []; this.doc = null; this.measured = {};
    this.snapOn = true; this.clip = null;
    // Element registry (the palette catalogue): instance-scoped, seeded with
    // the built-in defs. Importers add their own with registerElement() or
    // the `elements` option of createStudio(). Emits 'elements' on change.
    this._elements = new Map();
    for (const def of BUILTIN_ELEMENTS) this._elements.set(def.id, def);
    this.hist = { stack: [], idx: -1 }; this.session = null; this.guides = []; this.marquee = null;
    this.raf = 0; this.editing = null; this.activated = false; this.templateKey = null; this.lastTemplateKey = null;
    this._rev = 0; // project revision — Pages-thumbnail cache key (P1-28)
    this._svgCache = null;
    this._corruptAutosave = null; // { key, raw, at } when the autosave JSON was corrupt (P0-9)
    this._quotaWarned = false;
    this._lastNudge = null; // arrow-key coalescing (P1-24)
    this._lastRenderError = null;
    // Debounced commit for Data-tab edits (P1-10): the form mutates the
    // data object in place on every keystroke, so committing on each one
    // would flood history; this commits once the user pauses.
    this._dataCommit = debounce(() => { if (this.P) this.commit(); }, 500);
    this.autosaveFn = debounce(() => {
      if (!this.options.autosave || !this.P) return;
      // P0-9: never autosave over a corrupt autosave the user has not
      // dealt with — the next commit would destroy whatever was saved.
      if (this._corruptAutosave) return;
      try { localStorage.setItem(this.options.storageKey || 'folio-studio-project', JSON.stringify({ ...JSON.parse(this.snapshot()), fonts: this.P.fonts, templateKey: this.templateKey, lastTemplateKey: this.lastTemplateKey })); }
      catch (e) {
        if (!this._quotaWarned) {
          this._quotaWarned = true;
          this.emit('toast', { message: 'Autosave failed — browser storage is full. Use Save file in the Project tab.' });
        }
      }
    }, 600);
    this._onKey = (ev) => this.onKey(ev);
    this._onPaste = (ev) => this.onPaste(ev);
    this._onZoom = () => { if (this.stage.overlay) this.drawOverlay(); };
    this._onDrop = (e) => {
      e.preventDefault();
      this.stage.viewport.classList.remove('drop-ok');
      const defId = e.dataTransfer.getData('application/x-folio-element');
      if (defId) { this._dropPalette(defId, e); return; }
      const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
      // P1-25: a decode/validation failure on drop used to be an
      // unhandled rejection.
      if (f) this.addImageFile(f).catch((err) => this.emit('toast', { message: err.message }));
    };
    this._onDragOver = (e) => {
      e.preventDefault();
      const types = [...e.dataTransfer.types];
      if (types.includes('application/x-folio-element') || types.includes('Files')) {
        e.dataTransfer.dropEffect = 'copy';
        this.stage.viewport.classList.add('drop-ok');
      }
    };
    this._onDragLeave = (e) => {
      if (e.relatedTarget && this.stage.viewport.contains(e.relatedTarget)) return;
      this.stage.viewport.classList.remove('drop-ok');
    };
  }

  get emit() { return this.events.emit.bind(this.events); }

  // ---- getters the importer's UI reads -------------------------------------------
  get project() { return this.P; }
  get name() { return this.P?.name; }
  getName() { return this.P?.name || 'design'; }
  get pageSize() { return this.P ? [this.P.width, this.P.height] : [0, 0]; }
  get pagePresets() { return PAGE_PRESETS; }
  get pageIndex() { return this.pageIdx; }
  get pageCount() { return this.P ? this.P.pages.length : 0; }
  get pages() { return this.P ? this.P.pages : []; }
  get elements() { return this.P ? this.P.pages[this.pageIdx].elements : []; }
  get selection() { return [...this.sel]; }
  get data() { return this.P ? this.P.data : {}; }
  get fonts() { return this.P ? this.P.fonts : []; }
  get canUndo() { return this.hist.idx > 0; }
  get canRedo() { return this.hist.idx < this.hist.stack.length - 1; }
  get starterNames() { return Object.keys(STARTERS); }
  elementById(id) { return this.P ? this.P.pages[this.pageIdx].elements.find(e => e.id === id) : undefined; }
  selectedElements() { return this.sel.map(id => this.elementById(id)).filter(Boolean); }
  boundsOf(e) { return { x: e.x, y: e.y, w: e.w, h: e.type === 'line' ? 0 : (this.measured[e.id]?.h ?? e.h) }; }

  // ---- lifecycle -------------------------------------------------------------------
  activate(payload) {
    if (payload?.template) {
      const key = templateKey(payload.template, payload.theme);
      // Reload only when the template context actually changed (or force): the
      // nav re-passes the Library's current template on every re-entry, and
      // reloading then would clobber a directly loaded project (a saved
      // project, or a spec applied from the Spec tab). lastTemplateKey
      // remembers the context the Designer last saw; templateKey records
      // whether the Designer is currently showing a template at all.
      if (payload.force || key !== this.lastTemplateKey) this.loadTemplate(payload.template, payload.data, payload.theme);
      else if (this.templateKey && payload.data !== undefined) this.setData(clone(payload.data)); // same template: sync data only, keep the user's edits
      this.lastTemplateKey = key;
    } else {
      this.ensureProject();
    }
    if (payload?.starter && STARTERS[payload.starter]) this.loadProject(STARTERS[payload.starter]());
    this.events.on('zoom', this._onZoom);
    document.addEventListener('keydown', this._onKey);
    document.addEventListener('paste', this._onPaste);
    this.stage.viewport.addEventListener('drop', this._onDrop);
    this.stage.viewport.addEventListener('dragover', this._onDragOver);
    this.stage.viewport.addEventListener('dragleave', this._onDragLeave);
    this.fullRefresh();
    this.stage.fit();
    setTimeout(() => this.stage.fit(), 60);
    this.activated = true;
  }

  deactivate() {
    this.events.off('zoom', this._onZoom);
    document.removeEventListener('keydown', this._onKey);
    document.removeEventListener('paste', this._onPaste);
    this.stage.viewport.removeEventListener('drop', this._onDrop);
    this.stage.viewport.removeEventListener('dragover', this._onDragOver);
    this.stage.viewport.removeEventListener('dragleave', this._onDragLeave);
    this.session = null; this.editing = null; this.sel = [];
    this.activated = false;
  }

  // ---- project -----------------------------------------------------------------------
  /** Load the initial project (options.project, autosaved project, starter, or the certificate) if the Designer has none yet. */
  ensureProject() {
    if (this.P) return;
    let saved = null;
    if (this.options.autosave) {
      const key = this.options.storageKey || 'folio-studio-project';
      const raw = localStorage.getItem(key);
      if (raw) {
        try { saved = JSON.parse(raw); }
        catch {
          // P0-9: a corrupt autosave used to be swallowed and then
          // overwritten by the next commit — permanent data loss. Keep
          // the raw string aside under a dated key, tell the user, and
          // refuse to autosave until they choose what to do with it.
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          try { localStorage.setItem(`${key}.corrupt-${stamp}`, raw); } catch { /* quota */ }
          this._corruptAutosave = { key, raw, at: stamp };
          this.emit('toast', { message: 'Your saved design could not be read (corrupt autosave). It was kept aside — see the Project tab — and autosave is paused until you discard it.' });
        }
      }
    }
    if (this.options.project) this.loadProject(this.options.project);
    else if (saved?.pages?.length) {
      // Strip the autosave bookkeeping (templateKey/lastTemplateKey) so it
      // never lands in the project/spec; restore it on the Designer so a
      // restored project is not clobbered by the nav's template re-pass.
      const { templateKey: savedKey, lastTemplateKey: savedLast, ...project } = saved;
      this.loadProject(project);
      this.templateKey = savedKey || null;
      this.lastTemplateKey = savedLast || null;
    }
    else if (this.options.starter && STARTERS[this.options.starter]) this.loadProject(STARTERS[this.options.starter]());
    else this.loadProject(STARTERS.Certificate());
  }
  /** The corrupt autosave kept aside by ensureProject(), if any. */
  getCorruptAutosave() { return this._corruptAutosave; }
  /** Discard the corrupt autosave (and its kept-aside copy) and resume autosaving. */
  discardCorruptAutosave() {
    if (!this._corruptAutosave) return false;
    try { localStorage.removeItem(`${this._corruptAutosave.key}.corrupt-${this._corruptAutosave.at}`); } catch { /* ignore */ }
    this._corruptAutosave = null;
    this.autosaveFn();
    return true;
  }
  loadProject(p) {
    // P0-8: validate the shape before anything reads p.pages[0] — a
    // malformed project used to crash the stage with an uncaught
    // TypeError and no error banner.
    validateProjectShape(p);
    // Assets are the studio's reusable gallery (logos, photos, signatures).
    // A project that carries no `assets` field — a template conversion, a
    // starter — keeps the gallery the user already built; a project that
    // carries one (a saved file, an autosave, a spec) uses its own.
    const prevAssets = this.P?.assets;
    this.templateKey = null; // a directly loaded project is not "the template" any more
    this.P = { fonts: [], data: {}, assets: [], preset: 'strict', docOptions: {}, ...p };
    if (!Array.isArray(this.P.assets)) this.P.assets = [];
    if (p.assets === undefined && prevAssets?.length) this.P.assets = prevAssets;
    this.ensureFonts(this.P);
    this.pageIdx = Math.max(0, Math.min(p.pageIdx ?? 0, this.P.pages.length - 1));
    this.sel = Array.isArray(p.sel) ? p.sel.filter(id => this.P.pages.flatMap(pg => pg.elements).some(e => e.id === id)) : [];
    this.hist = { stack: [], idx: -1 };
    this._rev++;
    this.commit(true);
  }
  newProject() { this.loadProject(newProject()); }
  loadStarter(name) {
    if (STARTERS[name]) { this.loadProject(STARTERS[name]()); this.stage.fit(); }
  }
  /** Load a library template as an editable project (converted, not approximated).
   *  Returns the conversion stats, and toasts a one-line summary when the
   *  conversion dropped or approximated anything (P1-18) — the loss used
   *  to be silent. Also emits 'conversion' { stats, template }. */
  loadTemplate(name, data, theme) {
    const { project, stats } = convertTemplate(name, data, theme);
    this.loadProject(project);
    this.templateKey = templateKey(name, theme);
    this.lastTemplateKey = this.templateKey;
    const summary = summarizeConversionStats(stats);
    if (summary) this.emit('toast', { message: `${summary} — see the README “Fidelity limits” section.` });
    this.emit('conversion', { stats, template: name });
    return stats;
  }
  getProject() { return this.P; }
  toJSON() { return JSON.stringify({ ...JSON.parse(this.snapshot()), fonts: this.P.fonts }); }
  loadProjectJSON(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw new Error(`Project JSON: ${e.message}`); }
    this.loadProject(parsed); // loadProject validates the shape (P0-8)
  }
  setProjectName(name) { this.P.name = name; this.commit(); this.schedule(); }
  setPageSize(w, h) {
    this.P.width = Math.max(50, w); this.P.height = Math.max(50, h);
    this.commit(); this.fullRefresh(); this.stage.fit();
  }
  swapOrientation() {
    [this.P.width, this.P.height] = [this.P.height, this.P.width];
    this.commit(); this.fullRefresh(); this.stage.fit();
  }
  setPageBackground(paint) { this.cur().background = paint; this.commit(); this.schedule(); }
  setData(data) { this.P.data = data; this.commit(); this.schedule(); }
  setProjectData(data) { return this.setData(data); }
  getData() { return this.P.data; }
  /** Commit Data-tab edits once the user pauses typing (P1-10). The
   *  data form mutates the data object in place; without this, edits
   *  were never committed and never autosaved. */
  scheduleCommit() { this._dataCommit(); }
  // ---- document options (preset + overrides; see js/doc-options.js) ----
  getPreset() { return this.P?.preset || 'strict'; }
  /** Select a document preset ('strict' | 'lenient' | 'single-page' |
   *  'draft'). Stored on the project, so it persists in the project JSON
   *  and the Spec. */
  setPreset(preset) { this.P.preset = preset; this.commit(); this.schedule(); }
  getDocOptions() { return { ...(this.P?.docOptions || {}) }; }
  /** Override one document option on top of the preset (e.g.
   *  setDocOption('pagination', 'off')). Pass undefined to clear it. */
  setDocOption(key, value) {
    if (value === undefined) delete this.P.docOptions[key];
    else this.P.docOptions[key] = value;
    this.commit(); this.schedule();
  }

  // ---- pages ---------------------------------------------------------------------------
  addPage() {
    this.P.pages.push(newPage());
    this.pageIdx = this.P.pages.length - 1; this.sel = [];
    this.commit(); this.fullRefresh();
  }
  duplicatePage() {
    const c = clone(this.cur());
    c.id = uid(); c.elements.forEach(e => { e.id = uid(); });
    this.P.pages.splice(this.pageIdx + 1, 0, c); this.pageIdx++;
    this.commit(); this.fullRefresh();
  }
  deletePage() {
    if (this.P.pages.length < 2) { this.emit('toast', { message: 'A design needs at least one page' }); return; }
    this.P.pages.splice(this.pageIdx, 1);
    this.pageIdx = Math.max(0, this.pageIdx - 1); this.sel = [];
    this.commit(); this.fullRefresh();
  }
  /** Move a page to a new position (drag-and-drop in the Pages tab). The
   *  moved page becomes the current page. Dropping a page onto itself is
   *  a no-op. */
  movePage(from, to) {
    const n = this.P.pages.length;
    if (from < 0 || from >= n || to < 0 || to >= n || from === to) return;
    const [p] = this.P.pages.splice(from, 1);
    this.P.pages.splice(to, 0, p);
    this.pageIdx = to; this.sel = [];
    this.commit(); this.fullRefresh();
  }
  setPageIndex(i) {
    this.pageIdx = Math.max(0, Math.min(this.P.pages.length - 1, i));
    this.sel = [];
    this.fullRefresh();
  }

  // ---- fonts ----------------------------------------------------------------------------
  addFont(family, bytes) {
    const f = addCustomFont(family, bytes);
    this.P.fonts.push({ family, b64: toBase64(bytes) });
    this.autosaveFn(); this.renderNow();
    return f;
  }
  addCustomFont(name, bytes) { return this.addFont(name, bytes); }
  fontFamilies() { return fontFamilies(); }
  fontWeights(family) { return fontWeights(family); }

  // ---- assets (the reusable gallery: logos, photos, signatures) --------------
  /** The project's asset gallery, ensuring a project exists first. */
  getAssets() {
    this.ensureProject();
    if (!Array.isArray(this.P.assets)) this.P.assets = [];
    return this.P.assets;
  }
  addAsset(asset) {
    const a = this.getAssets();
    a.push(asset);
    this.commit(); this.autosaveFn();
    return asset;
  }
  removeAsset(id) {
    const a = this.getAssets();
    const i = a.findIndex(x => x.id === id);
    if (i < 0) return false;
    a.splice(i, 1);
    this.commit(); this.autosaveFn();
    return true;
  }

  // ---- history ----------------------------------------------------------------------------
  snapshot() { return JSON.stringify({ name: this.P.name, width: this.P.width, height: this.P.height, pages: this.P.pages, data: this.P.data, assets: this.P.assets || [], template: this.P.template, theme: this.P.theme, preset: this.P.preset || 'strict', docOptions: this.P.docOptions || {}, pageIdx: this.pageIdx, sel: [...this.sel] }); }
  commit(initial = false, { replace = false } = {}) {
    const s = this.snapshot();
    if (this.hist.stack[this.hist.idx] === s) return;
    if (replace && this.hist.stack.length > 1) {
      // Coalesce into the previous entry (arrow-key nudges, P1-24):
      // replace the top snapshot instead of pushing a new one.
      this.hist.stack[this.hist.idx] = s;
    } else {
      this.hist.stack.length = this.hist.idx + 1;
      this.hist.stack.push(s);
      if (this.hist.stack.length > 80) this.hist.stack.shift();
      this.hist.idx = this.hist.stack.length - 1;
    }
    // P1-25: cap history by bytes, not just by entries — a project with a
    // multi-MB embedded image is ~80 × that size as JSON strings. Drop
    // the oldest entries (never the current one) past 8 MB total.
    let bytes = this.hist.stack.reduce((a, x) => a + x.length, 0);
    while (bytes > 8 * 1024 * 1024 && this.hist.stack.length > 2) {
      bytes -= this.hist.stack[0].length;
      this.hist.stack.shift();
      this.hist.idx--;
    }
    this._rev++;
    this.emitHistory();
    this.autosaveFn();
    if (!initial) this.emit('change', { project: this.P });
  }
  restore(s) {
    const o = JSON.parse(s);
    this.P.name = o.name; this.P.width = o.width; this.P.height = o.height; this.P.pages = o.pages; this.P.data = o.data;
    this.P.assets = Array.isArray(o.assets) ? o.assets : [];
    if (o.template !== undefined) this.P.template = o.template; else delete this.P.template;
    if (o.theme !== undefined) this.P.theme = o.theme; else delete this.P.theme;
    if (o.preset !== undefined) this.P.preset = o.preset;
    if (o.docOptions !== undefined) this.P.docOptions = o.docOptions;
    // P1-24: undo restores the page (and selection) the snapshot was
    // taken on — it used to only clamp the current page.
    this.pageIdx = Math.max(0, Math.min(o.pageIdx ?? this.pageIdx, this.P.pages.length - 1));
    this.sel = Array.isArray(o.sel) ? o.sel.filter(id => this.elementById(id)) : this.sel.filter(id => this.elementById(id));
    this._rev++;
    this.fullRefresh(); this.autosaveFn();
  }
  undo() { if (this.hist.idx > 0) { this.hist.idx--; this.restore(this.hist.stack[this.hist.idx]); this.emitHistory(); } }
  redo() { if (this.hist.idx < this.hist.stack.length - 1) { this.hist.idx++; this.restore(this.hist.stack[this.hist.idx]); this.emitHistory(); } }
  emitHistory() { this.emit('history', { canUndo: this.canUndo, canRedo: this.canRedo }); }

  // ---- rendering -----------------------------------------------------------------------------
  schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.renderNow(); }); }
  touch() { this.schedule(); }
  renderNow() {
    if (!this.P) return;
    try {
      const r = buildDoc(this.P, this.P.data);
      this.doc = r.doc; this.measured = r.measured;
      this._lastRenderError = null;
      if (r.warnings.length) this.emit('toast', { message: r.warnings.join(' · ') });
      this.stage.show(this.doc, { page: this.pageIdx });
      this.stage.clearError();
      this.stage.ensureOverlay();
      this.drawOverlay();
      this.emit('status', { text: `${this.P.name} · page ${this.pageIdx + 1}/${this.doc.pages.length} · ${this.P.width.toFixed(0)}×${this.P.height.toFixed(0)} px · ${this.cur().elements.length} objects${r.overflowed ? ' · OVERFLOWED' : ''}` });
      this.emit('render', { page: this.pageIdx, pageCount: this.doc.pages.length, selection: [...this.sel] });
    } catch (e) {
      // P1-23: a failed run must not leave the previous successful
      // document in place — exports would silently ship stale output.
      this.doc = null; this.measured = {};
      this._lastRenderError = e;
      this.stage.error(e);
    }
  }
  fullRefresh() {
    this.renderNow();
    this.emit('change', { project: this.P });
    this.emitHistory();
  }
  getDoc() {
    if (this._lastRenderError || !this.doc) throw new Error('No successful render yet — fix the error shown in the banner before exporting.');
    return this.doc;
  }
  getPage() { return this.pageIdx; }

  // ---- selection -----------------------------------------------------------------------------
  select(ids) {
    this.sel = ids;
    this.drawOverlay();
    this.emit('selection', { ids: [...this.sel], elements: this.selectedElements() });
  }

  // ---- element registry (the palette catalogue) --------------------------------
  // A def is { id, type?, label, category, icon, keywords?, defaults?, create? }.
  // Simple defs (type + defaults) create one element of a built-in type;
  // compound defs (create(designer)) add several elements and return them.
  // Registering/unregistering emits 'elements' so a palette can re-render.
  registerElement(def) {
    if (!def || !def.id) throw new Error('registerElement: def needs an id');
    this._elements.set(def.id, def);
    this.emit('elements', { defs: this.listElements() });
    return def;
  }
  unregisterElement(id) {
    const ok = this._elements.delete(id);
    if (ok) this.emit('elements', { defs: this.listElements() });
    return ok;
  }
  /** Defs in registration order (built-ins first, then custom ones). */
  listElements() { return [...this._elements.values()]; }
  getElementDef(id) { return this._elements.get(id) || null; }
  /** Add a palette item by def id. Simple defs go through addElement (centred
   *  on the page, or on `at` — a {x, y} page point to centre on, e.g. a
   *  palette drop); factory defs run def.create(designer) and select what they
   *  return (the whole group re-centred on `at` when given). Returns the
   *  created element(s), or null for an unknown id. */
  addElementFromDef(id, at) {
    const def = this.getElementDef(id);
    if (!def) return null;
    if (typeof def.create === 'function') {
      const out = def.create(this);
      const els = (Array.isArray(out) ? out : out ? [out] : []).filter(Boolean);
      const ids = els.map(e => (typeof e === 'string' ? e : e.id)).filter(Boolean);
      if (at && els.length) {
        const box = this.groupBox(els);
        const dx = round(at.x - (box.x0 + box.x1) / 2), dy = round(at.y - (box.y0 + box.y1) / 2);
        for (const e of els) this.updateElement(e.id, { x: e.x + dx, y: e.y + dy });
      }
      this.commit(); // capture any repositioning the factory did via updateElement
      if (ids.length) this.select(ids);
      return els;
    }
    return this.addElement(def.type, { name: def.label, ...(def.defaults || {}) }, at ? { at } : {});
  }
  /** A palette item was dropped on the stage: add it centred on the drop
   *  point (clamped to the page). Image defs need a file, so the importer
   *  is asked for one ('requestPaletteImage', with the def id and the drop
   *  point in page coordinates) instead of adding anything yet. */
  _dropPalette(defId, e) {
    const def = this.getElementDef(defId);
    if (!def) return;
    const p = this.stage.toPage(e);
    const at = { x: Math.max(0, Math.min(this.P.width, p.x)), y: Math.max(0, Math.min(this.P.height, p.y)) };
    if (def.type === 'image') { this.emit('requestPaletteImage', { def: def.id, x: at.x, y: at.y }); return; }
    this.addElementFromDef(def.id, at);
  }

  // ---- element mutations ----------------------------------------------------------------------
  /** Add one element, centred on the page — or on `opts.at`, a {x, y} page
   *  point to centre on (e.g. a palette drop) — and selected.
   *  `opts.commit === false` skips the history commit — used by compound
   *  factories so a multi-part add records a single history entry
   *  (addElementFromDef commits once). */
  addElement(type, over = {}, opts = {}) {
    const e = newElement(type, over);
    if (opts.at) { e.x = round(opts.at.x - e.w / 2); e.y = round(opts.at.y - e.h / 2); }
    else { e.x = round((this.P.width - e.w) / 2); e.y = round((this.P.height - Math.max(e.h, 40)) / 2); }
    this.cur().elements.push(e);
    if (opts.commit !== false) this.commit();
    this.select([e.id]); this.schedule();
    return e;
  }
  /** Add an image from a File (PNG/JPEG only, ≤8 MB, downscaled to
   *  2048px on a side — P1-25). Decodes it to size it, capped at 420px
   *  on the page. `at` is an optional {x, y} page point to centre on
   *  (palette drop). Throws a user-facing Error when the file is not a
   *  supported image or cannot be decoded. */
  async addImageFile(file, at) {
    validateImageFile(file);
    let dataURL;
    try {
      dataURL = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the image file.')); r.readAsDataURL(file); });
    } catch (e) { throw new Error(e.message || 'Could not read the image file.'); }
    let img;
    try {
      img = new Image(); img.src = dataURL; await img.decode();
    } catch { throw new Error('Could not decode that image file — it may be corrupt or an unsupported format.'); }
    const down = await downscaleDataUrl(dataURL, img.naturalWidth || img.width, img.naturalHeight || img.height).catch(() => ({ src: dataURL, w: img.width, h: img.height }));
    const w = down.w || img.width, h = down.h || img.height;
    const s = Math.min(1, 420 / w, 420 / h);
    return this.addImage(down.src, file.name.replace(/\.[^.]+$/, ''), round(w * s), round(h * s), at);
  }
  /** Add an image from a data URL with explicit size. */
  addImage(dataURL, name, w, h, at) {
    return this.addElement('image', { src: dataURL, w, h, name }, at ? { at } : {});
  }
  /** Replace an element's image from a data URL. */
  replaceImage(id, dataURL) {
    const e = this.elementById(id); if (!e) return;
    e.src = dataURL; this.commit(); this.schedule();
  }
  /** Mutate an element: mut is a function (called with the element) or a patch object (shallow-merged). Re-renders; does not commit — call commit() on change, like the field editors do. */
  updateElement(id, mut) {
    const e = this.elementById(id); if (!e) return;
    if (typeof mut === 'function') mut(e); else Object.assign(e, mut);
    this.schedule();
  }
  deleteElements(ids = this.sel) {
    if (!ids.length) return;
    this.cur().elements = this.cur().elements.filter(e => !ids.includes(e.id));
    this.sel = [];
    this.commit(); this.fullRefresh();
  }
  duplicate() {
    const copies = this.selectedElements().map(e => {
      const c = clone(e);
      c.id = uid(); c.x += 16; c.y += 16; c.name += ' copy';
      return c;
    });
    this.cur().elements.push(...copies);
    this.commit(); this.select(copies.map(c => c.id)); this.schedule();
  }
  order(kind) {
    const ALIASES = { forward: 'up', backward: 'down' };
    const k = ALIASES[kind] ?? kind;
    if (!['front', 'back', 'up', 'down'].includes(k)) throw new Error(`order: unknown kind "${kind}". Expected front | back | up (forward) | down (backward)`);
    const els = this.cur().elements, ids = this.sel;
    const picked = els.filter(e => ids.includes(e.id)), rest = els.filter(e => !ids.includes(e.id));
    if (k === 'front') this.cur().elements = [...rest, ...picked];
    else if (k === 'back') this.cur().elements = [...picked, ...rest];
    else {
      const idx = els.findIndex(e => ids.includes(e.id)), last = els.length - 1 - [...els].reverse().findIndex(e => ids.includes(e.id));
      if (k === 'up' && last < els.length - 1) { const [n] = els.splice(last + 1, 1); els.splice(idx, 0, n); }
      if (k === 'down' && idx > 0) { const [n] = els.splice(idx - 1, 1); els.splice(last, 0, n); }
    }
    this.commit(); this.schedule();
  }
  /** Move element `id` to just after element `afterId` (layers drag-reorder). */
  reorderElement(id, afterId) {
    const arr = this.cur().elements;
    const from = arr.findIndex(x => x.id === id);
    if (from < 0 || id === afterId) return;
    const [m] = arr.splice(from, 1);
    const to = arr.findIndex(x => x.id === afterId);
    arr.splice(to + 1, 0, m);
    this.commit(); this.schedule();
  }
  align(how) {
    const ALIASES = { center: 'hcenter', middle: 'vcenter' };
    const h = ALIASES[how] ?? how;
    if (!['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'].includes(h)) throw new Error(`align: unknown alignment "${how}". Expected left | center (hcenter) | right | top | middle (vcenter) | bottom`);
    const els = this.selectedElements(); if (!els.length) return;
    const box = els.length > 1 ? this.groupBox(els) : { x0: 0, y0: 0, x1: this.P.width, y1: this.P.height };
    for (const e of els) {
      const b = this.boundsOf(e);
      if (h === 'left') e.x = round(box.x0 + (e.x - b.x));
      if (h === 'hcenter') e.x = round((box.x0 + box.x1) / 2 - b.w / 2);
      if (h === 'right') e.x = round(box.x1 - b.w);
      if (h === 'top') e.y = round(box.y0);
      if (h === 'vcenter') e.y = round((box.y0 + box.y1) / 2 - b.h / 2);
      if (h === 'bottom') e.y = round(box.y1 - b.h);
    }
    this.commit(); this.schedule();
  }
  copy() {
    this.clip = clone(this.selectedElements());
    this.emit('toast', { message: `Copied ${this.clip.length} object(s)` });
  }
  paste() {
    if (!this.clip?.length) return;
    const copies = clone(this.clip).map(c => { c.id = uid(); c.x += 20; c.y += 20; return c; });
    this.clip = clone(copies);
    this.cur().elements.push(...copies);
    this.commit(); this.select(copies.map(c => c.id)); this.schedule();
  }
  setSnap(on) { this.snapOn = on; }
  getSnap() { return this.snapOn; }

  // ---- exports (return data; the importer decides what to do with it) --------------------------
  get slug() { return slugify(this.P.name); }
  toPDF() { return pdfBytes(buildDoc(this.P, this.P.data).doc); }
  toSVG(page = this.pageIdx, { live = false } = {}) { return svgBytes(buildDoc(this.P, this.P.data).doc, page, { live }); }
  toSVGs({ live = false } = {}) { return svgsBytes(buildDoc(this.P, this.P.data).doc, { live }); }
  /** Pages thumbnails, cached per project revision (P1-28): a plain
   *  toSVGs() is a second full buildDoc + serialise of every page, and
   *  the Pages tab used to pay it on every single change. */
  toSVGsCached({ live = false } = {}) {
    if (this._svgCache && this._svgCache.rev === this._rev && this._svgCache.live === live) return this._svgCache.svgs;
    const svgs = this.toSVGs({ live });
    this._svgCache = { rev: this._rev, live, svgs };
    return svgs;
  }
  toPNG(page = this.pageIdx, scale = 2) { return pngBytes(buildDoc(this.P, this.P.data).doc, page, scale); }
  /** Re-measures from a fresh buildDoc first (P1-22): the stored
   *  `measured` is from the last rAF render and can be stale if this is
   *  called synchronously after an edit. */
  toTemplateModule() { const { measured } = buildDoc(this.P, this.P.data); return toTemplateModule(this.P, this.P.data, measured); }
  toSvgTemplates() { return toSvgTemplates(this.P, this.P.data); }
  toProjectJSON() { return this.toJSON(); }

  // ---- internals ---------------------------------------------------------------------------------
  cur() { return this.P.pages[this.pageIdx]; }
  centerOf(e) { const b = this.boundsOf(e); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; }
  groupBox(els) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const e of els) { const b = this.boundsOf(e); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    return { x0, y0, x1, y1 };
  }
  ensureFonts(p) {
    for (const f of p.fonts || []) {
      if (!registry.families().includes(f.family)) {
        try { addCustomFont(f.family, fromBase64(f.b64)); } catch (e) { console.warn('font', f.family, e); }
      }
    }
  }

  drawOverlay() {
    const o = this.stage.ensureOverlay();
    o.replaceChildren();
    const z = this.stage.zoom, k = 1 / z;
    for (const id of this.sel) {
      const e = this.elementById(id); if (!e) continue;
      const b = this.boundsOf(e), c = this.centerOf(e);
      const g = S('g', { transform: e.rotate ? `rotate(${e.rotate} ${c.x} ${c.y})` : '' }, o);
      g.style.pointerEvents = 'none';
      if (e.type === 'line') S('line', { x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y, stroke: ACCENT, 'stroke-width': 1.2 * k, 'stroke-dasharray': `${4 * k} ${3 * k}` }, g);
      else S('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: ACCENT, 'stroke-width': 1.3 * k, 'stroke-dasharray': this.sel.length > 1 ? `${4 * k} ${3 * k}` : '' }, g);
      if (this.sel.length === 1 && !e.locked) {
        const hg = S('g', { transform: e.rotate ? `rotate(${e.rotate} ${c.x} ${c.y})` : '' }, o);
        const sz = 9 * k;
        for (const hn of handleSpec(e)) {
          const [px, py] = HPOS[hn];
          S('rect', { x: b.x + b.w * px - sz / 2, y: b.y + b.h * py - sz / 2, width: sz, height: sz, rx: 1.5 * k, fill: '#fff', stroke: ACCENT, 'stroke-width': 1.4 * k, 'data-h': hn, style: `cursor:${HCUR[hn]}` }, hg);
        }
        const ry = b.y - 26 * k;
        S('line', { x1: b.x + b.w / 2, y1: b.y, x2: b.x + b.w / 2, y2: ry, stroke: ACCENT, 'stroke-width': 1.2 * k, style: 'pointer-events:none' }, hg);
        S('circle', { cx: b.x + b.w / 2, cy: ry, r: 5.5 * k, fill: '#fff', stroke: ACCENT, 'stroke-width': 1.4 * k, 'data-h': 'rot', style: 'cursor:grab' }, hg);
      }
    }
    if (this.sel.length > 1) {
      const bb = this.groupBox(this.selectedElements());
      S('rect', { x: bb.x0, y: bb.y0, width: bb.x1 - bb.x0, height: bb.y1 - bb.y0, fill: 'none', stroke: ACCENT, 'stroke-width': 1 * k, style: 'pointer-events:none' }, o);
    }
    for (const gd of this.guides) {
      if (gd.x !== undefined) S('line', { x1: gd.x, y1: 0, x2: gd.x, y2: this.P.height, stroke: GUIDE, 'stroke-width': k, style: 'pointer-events:none' }, o);
      else S('line', { x1: 0, y1: gd.y, x2: this.P.width, y2: gd.y, stroke: GUIDE, 'stroke-width': k, style: 'pointer-events:none' }, o);
    }
    if (this.marquee) S('rect', { x: Math.min(this.marquee.a.x, this.marquee.b.x), y: Math.min(this.marquee.a.y, this.marquee.b.y), width: Math.abs(this.marquee.a.x - this.marquee.b.x), height: Math.abs(this.marquee.a.y - this.marquee.b.y), fill: 'rgba(79,70,229,.08)', stroke: ACCENT, 'stroke-width': k, style: 'pointer-events:none' }, o);
    o.onpointerdown = (ev) => this.onDown(ev);
    o.onpointermove = (ev) => this.onMove(ev);
    o.onpointerup = (ev) => this.onUp(ev);
    o.onpointercancel = (ev) => this.onUp(ev);
    o.ondblclick = (ev) => this.onDbl(ev);
  }

  hitTest(pt) {
    const els = this.cur().elements, pad = 5 / this.stage.zoom;
    for (let i = els.length - 1; i >= 0; i--) {
      const e = els[i]; if (e.hidden || e.locked) continue;
      const b = this.boundsOf(e), c = this.centerOf(e), a = rad(-e.rotate || 0);
      const dx = pt.x - c.x, dy = pt.y - c.y;
      const lx = c.x + dx * Math.cos(a) - dy * Math.sin(a), ly = c.y + dx * Math.sin(a) + dy * Math.cos(a);
      const p2 = e.type === 'line' ? Math.max(pad, (e.stroke?.width || 1) / 2 + pad) : 0;
      if (!(lx >= b.x - p2 && lx <= b.x + b.w + p2 && ly >= b.y - p2 && ly <= b.y + b.h + p2)) continue;
      if (!e.fill && (e.type === 'rect' || e.type === 'ellipse' || e.type === 'polygon')) {
        const band = Math.max(pad, (e.stroke?.width || 0) / 2 + pad);
        if (e.type === 'ellipse') { const r = Math.hypot((lx - b.x - b.w / 2) / (b.w / 2), (ly - b.y - b.h / 2) / (b.h / 2)); if (Math.abs(r - 1) > band * 2 / Math.min(b.w, b.h)) continue; }
        else if (lx > b.x + band && lx < b.x + b.w - band && ly > b.y + band && ly < b.y + b.h - band) continue;
      }
      return e;
    }
    return null;
  }

  snapMove(box, dx, dy) {
    this.guides = [];
    if (!this.snapOn) return [dx, dy];
    const t = 6 / this.stage.zoom;
    const tx = [0, this.P.width / 2, this.P.width], ty = [0, this.P.height / 2, this.P.height];
    for (const e of this.cur().elements) {
      if (this.sel.includes(e.id) || e.hidden) continue;
      const b = this.boundsOf(e); tx.push(b.x, b.x + b.w / 2, b.x + b.w); ty.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
    const axis = (vals, targets) => {
      let best = null;
      for (const v of vals) for (const tg of targets) { const d = tg - v; if (Math.abs(d) < t && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: tg }; }
      return best;
    };
    const bx = axis([box.x0 + dx, (box.x0 + box.x1) / 2 + dx, box.x1 + dx], tx), by = axis([box.y0 + dy, (box.y0 + box.y1) / 2 + dy, box.y1 + dy], ty);
    if (bx) { dx += bx.d; this.guides.push({ x: bx.at }); }
    if (by) { dy += by.d; this.guides.push({ y: by.at }); }
    return [dx, dy];
  }

  onDown(ev) {
    if (this.editing || ev.button !== 0) return;
    const o = ev.currentTarget; o.setPointerCapture(ev.pointerId);
    const pt = this.stage.toPage(ev), hn = ev.target.dataset?.h;
    if (hn) {
      const e = this.selectedElements()[0]; if (!e) return;
      const c = this.centerOf(e), b = this.boundsOf(e);
      this.session = { kind: hn === 'rot' ? 'rotate' : 'resize', h: hn, e, start: pt, orig: { x: e.x, y: e.y, w: e.w, h: b.h, rotate: e.rotate || 0 }, c, moved: false };
      return;
    }
    const hit = this.hitTest(pt);
    if (hit) {
      if (ev.shiftKey) this.select(this.sel.includes(hit.id) ? this.sel.filter(i => i !== hit.id) : [...this.sel, hit.id]);
      else if (!this.sel.includes(hit.id)) this.select([hit.id]);
      this.session = { kind: 'move', start: pt, items: this.selectedElements().filter(e => !e.locked).map(e => ({ e, x: e.x, y: e.y })), moved: false };
      this.session.box = this.groupBox(this.session.items.map(i => i.e));
    } else {
      if (!ev.shiftKey) this.select([]);
      this.marquee = { a: pt, b: pt }; this.session = { kind: 'marquee', moved: false };
    }
  }

  onMove(ev) {
    const pt = this.stage.toPage(ev), o = ev.currentTarget;
    if (!this.session) {
      const hn = ev.target.dataset?.h;
      o.style.cursor = hn ? HCUR[hn] : (this.hitTest(pt) ? 'move' : 'default');
      return;
    }
    this.session.moved = true;
    if (this.session.kind === 'move') {
      let dx = pt.x - this.session.start.x, dy = pt.y - this.session.start.y;
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      [dx, dy] = ev.altKey ? [dx, dy] : this.snapMove(this.session.box, dx, dy);
      for (const i of this.session.items) { i.e.x = round(i.x + dx); i.e.y = round(i.y + dy); }
    } else if (this.session.kind === 'rotate') {
      const { c } = this.session;
      let a = Math.atan2(pt.y - c.y, pt.x - c.x) * 180 / Math.PI + 90;
      if (ev.shiftKey) a = Math.round(a / 15) * 15;
      this.session.e.rotate = round(((a % 360) + 360) % 360 > 180 ? ((a % 360) + 360) % 360 - 360 : ((a % 360) + 360) % 360, 1);
    } else if (this.session.kind === 'resize') this.doResize(pt, ev.shiftKey);
    else if (this.session.kind === 'marquee') { this.marquee.b = pt; }
    this.schedule();
  }

  doResize(pt, keepAspect) {
    const { e, orig, h: hn } = this.session, th = rad(orig.rotate);
    const ox = orig.x + orig.w / 2, oy = orig.y + orig.h / 2;
    const hx = hn.includes('e') ? 1 : hn.includes('w') ? -1 : 0, hy = hn.includes('s') ? 1 : hn.includes('n') ? -1 : 0;
    const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    const [ax, ay] = rot(-hx * orig.w / 2, -hy * orig.h / 2, th);
    const A = { x: ox + ax, y: oy + ay };
    const [lx, ly] = rot(pt.x - A.x, pt.y - A.y, -th);
    let w = hx ? Math.max(8, hx * lx) : orig.w, h = hy ? Math.max(8, hy * ly) : orig.h;
    if (keepAspect && hx && hy) { const s = Math.max(w / orig.w, h / orig.h); w = orig.w * s; h = orig.h * s; }
    if (e.type === 'text') h = orig.h;
    const [cx2, cy2] = rot(hx * w / 2, hy * h / 2, th);
    const nc = { x: A.x + cx2, y: A.y + cy2 };
    e.w = round(w); if (e.type !== 'text') e.h = e.type === 'line' ? 0 : round(h);
    e.x = round(nc.x - w / 2); e.y = round(nc.y - (e.type === 'text' ? orig.h : h) / 2);
  }

  onUp(ev) {
    if (!this.session) return;
    const s = this.session; this.session = null; this.guides = [];
    if (s.kind === 'marquee' && this.marquee) {
      const a = this.marquee.a, b = this.marquee.b;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      this.marquee = null;
      if (s.moved) {
        const ids = this.cur().elements.filter(e => !e.hidden && !e.locked).filter(e => { const bb = this.boundsOf(e); return bb.x < x1 && bb.x + bb.w > x0 && bb.y <= y1 && bb.y + bb.h >= y0; }).map(e => e.id);
        this.select(ids);
      } else this.drawOverlay();
      return;
    }
    if (s.moved) { this.commit(); this.emit('change', { project: this.P }); }
    this.drawOverlay();
    void ev;
  }

  onDbl(ev) {
    const pt = this.stage.toPage(ev), hit = this.hitTest(pt);
    if (!hit) return;
    if (hit.type === 'text') this.startTextEdit(hit);
    else if (hit.type === 'image') this.emit('requestImage', { id: hit.id });
  }

  startTextEdit(e) {
    const stage = this.stage;
    this.select([e.id]);
    const z = stage.zoom, t = e.text, b = this.boundsOf(e);
    const ta = document.createElement('textarea');
    ta.value = t.content;
    Object.assign(ta.style, {
      position: 'absolute', left: e.x * z + 'px', top: e.y * z + 'px', width: e.w * z + 'px',
      minHeight: Math.max(b.h * z, 30) + 'px', fontFamily: `'${t.font}'`, fontSize: t.size * z + 'px',
      lineHeight: t.lineHeight, textAlign: t.align === 'justify' ? 'left' : t.align, color: '#111',
      background: 'rgba(255,255,255,.88)', border: '1.5px solid ' + ACCENT, borderRadius: '2px',
      padding: '0', margin: '0', zIndex: 6, resize: 'none', overflow: 'hidden',
      transformOrigin: 'center', transform: e.rotate ? `rotate(${e.rotate}deg)` : '',
      boxShadow: '0 0 0 3px rgba(79,70,229,.18)'
    });
    this.editing = ta;
    stage.paper.append(ta);
    ta.focus(); ta.select();
    const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    const before = t.content;
    const done = (cancel) => {
      if (!this.editing) return;
      if (cancel) t.content = before;
      this.editing = null; ta.remove();
      this.commit(); this.fullRefresh();
    };
    ta.oninput = () => { t.content = ta.value; fit(); this.schedule(); };
    ta.onblur = () => done(false);
    ta.onkeydown = (k) => { if (k.key === 'Escape') { k.preventDefault(); done(true); } k.stopPropagation(); };
    fit();
  }

  onKey(ev) {
    if (this.editing || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable) return;
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? this.redo() : this.undo(); }
    else if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); this.redo(); }
    else if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); this.duplicate(); }
    else if (mod && ev.key.toLowerCase() === 'c') { this.copy(); }
    else if (mod && ev.key.toLowerCase() === 'v') { this.paste(); }
    else if (mod && ev.key.toLowerCase() === 'a') { ev.preventDefault(); this.select(this.cur().elements.filter(e => !e.hidden && !e.locked).map(e => e.id)); }
    else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); this.deleteElements(); }
    else if (ev.key === 'Escape') this.select([]);
    else if (ev.key.startsWith('Arrow') && this.sel.length) {
      ev.preventDefault();
      const d = ev.shiftKey ? 10 : 1;
      for (const e of this.selectedElements()) {
        if (e.locked) continue;
        if (ev.key === 'ArrowLeft') e.x -= d;
        if (ev.key === 'ArrowRight') e.x += d;
        if (ev.key === 'ArrowUp') e.y -= d;
        if (ev.key === 'ArrowDown') e.y += d;
      }
      // P1-24: coalesce consecutive arrow-key nudges into one history
      // entry — nudging 20 times used to burn 20 of the 80 slots.
      const idsKey = [...this.sel].sort().join(',');
      const now = Date.now();
      const coalesce = this._lastNudge && now - this._lastNudge.at < 1000 && this._lastNudge.ids === idsKey;
      this._lastNudge = { at: now, ids: idsKey };
      this.commit(false, { replace: coalesce });
      this.schedule();
    }
  }

  onPaste(ev) {
    const f = [...(ev.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
    if (f && !/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) {
      ev.preventDefault();
      // P1-25: decode/validation failures used to be unhandled rejections.
      this.addImageFile(f).catch((e) => this.emit('toast', { message: e.message }));
    }
  }
}
