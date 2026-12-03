// Library mode: pick a bundled template, edit its data and theme, preview live.
// Headless: an instance-bound controller. It owns the template/data/theme
// state and the rendered document; the importer renders the gallery, the data
// form and the theme controls from the getters below and the 'change' event.
// Custom themes (the user's own named colour sets, per template) are kept in
// localStorage under folio.customThemes.v1.
// Library data and theme overrides are persisted per template in
// localStorage under folio.library.v1 (P1-10) — they used to be session-only
// and silently lost on reload. The UI says so; the Designer project is a
// separate copy (see the README "Library vs Designer data" note).
import { Folio, registry } from './engine.js';
import { pdfBytes, svgBytes, svgsBytes, pngBytes, slugify } from './export.js';
import { debounce, clone } from './util.js';

const CUSTOM_KEY = 'folio.customThemes.v1';
const LIBRARY_KEY = 'folio.library.v1';

export class Library {
  id = 'library';
  label = 'Library';

  constructor(ctx) {
    this.stage = ctx.stage;
    this.events = ctx.events;
    this.name = 'certificate';
    this.data = null; this.themeName = null; this.themeOv = {}; this.doc = null;
    this.customThemes = this._loadCustomThemes();
    this.refresh = debounce(() => this.refreshNow(), 90);
  }

  get emit() { return this.events.emit.bind(this.events); }

  // ---- custom themes (named colour sets the user defines, per template) ----
  _loadCustomThemes() {
    try {
      if (typeof localStorage === 'undefined') return {};
      return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '{}') || {};
    } catch { return {}; }
  }
  _persistCustomThemes() {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(CUSTOM_KEY, JSON.stringify(this.customThemes)); } catch { /* quota */ }
  }
  /** Custom themes saved for the current template: { name: themeObject }. */
  getCustomThemes() { return { ...(this.customThemes?.[this.name] || {}) }; }
  isCustomTheme(name) { return !!(this.customThemes?.[this.name]?.[name]); }
  /** Resolve a theme name to its object: a custom theme first, then a preset. */
  themeObject(templateName, themeName) {
    const custom = this.customThemes?.[templateName]?.[themeName];
    if (custom) return clone(custom);
    const t = Folio.template(templateName);
    return t.themes?.[themeName] ? clone(t.themes[themeName]) : undefined;
  }
  /** The current merged theme (base preset/custom + overrides), or undefined. */
  getTheme() {
    if (!this.themeName) return undefined;
    const base = this.themeObject(this.name, this.themeName);
    return base ? { ...base, ...this.themeOv } : undefined;
  }
  /** Save the given theme object under `name` for the current template.
   *  Returns false when the name collides with a preset (a custom theme
   *  would shadow it). */
  saveCustomTheme(name, themeObj) {
    const t = Folio.template(this.name);
    if (t.themes && Object.prototype.hasOwnProperty.call(t.themes, name)) return false;
    if (!themeObj || typeof themeObj !== 'object') return false;
    (this.customThemes[this.name] ||= {})[name] = clone(themeObj);
    this._persistCustomThemes();
    return true;
  }
  deleteCustomTheme(name) {
    if (!this.customThemes?.[this.name]?.[name]) return false;
    delete this.customThemes[this.name][name];
    if (this.themeName === name) { this.themeName = Object.keys(Folio.template(this.name).themes || {})[0] || null; this.themeOv = {}; }
    this._persistCustomThemes();
    this.refreshNow();
    return true;
  }

  // ---- library data/theme persistence (P1-10) ----
  _loadLibraryState() {
    try {
      if (typeof localStorage === 'undefined') return {};
      return JSON.parse(localStorage.getItem(LIBRARY_KEY) || '{}') || {};
    } catch { return {}; }
  }
  _persistLibraryState() {
    try {
      if (typeof localStorage === 'undefined') return;
      const all = this._loadLibraryState();
      all[this.name] = { data: this.data, themeName: this.themeName, themeOv: this.themeOv };
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(all));
    } catch { /* quota — data/theme stay session-only */ }
  }
  /** True when the Library has a saved data/theme state for this template. */
  hasSavedState(name = this.name) { return !!this._loadLibraryState()[name]; }

  activate(payload) {
    if (!this.data) this.load(this.name);
    if (payload?.template) this.load(payload.template);
    this.refreshNow();
    this.stage.fit();
  }
  deactivate() {}

  load(name) {
    const t = Folio.template(name);
    this.name = name;
    // Restore the saved Library data/theme for this template when there
    // is one; otherwise start from the template's sample data.
    const saved = this._loadLibraryState()[name];
    this.data = saved?.data ? clone(saved.data) : clone(t.sample);
    this.themeName = saved?.themeName ?? (Object.keys(t.themes || {})[0] || null);
    this.themeOv = saved?.themeOv ? { ...saved.themeOv } : {};
  }
  selectTemplate(name) {
    this.load(name);
    this.refreshNow();
    this.stage.fit();
  }

  getTemplates() {
    return Folio.templates.map(t => ({ name: t.name, title: t.title, description: t.description, themes: Object.keys(t.themes || {}) }));
  }
  getTemplate(name) { return Folio.template(name); }
  getName() { return this.name; }
  getData() { return this.data; }
  setData(data) { this.data = data; this._persistLibraryState(); this.refresh(); }
  touch() { this._persistLibraryState(); this.refresh(); }
  resetData() {
    // Reset means back to the template's sample data — clear the saved
    // Library state first, or load() would restore it straight back.
    try {
      if (typeof localStorage !== 'undefined') {
        const all = this._loadLibraryState();
        delete all[this.name];
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(all));
      }
    } catch { /* ignore */ }
    this.load(this.name); this.refreshNow();
  }
  getThemeName() { return this.themeName; }
  getThemeOverrides() { return { ...this.themeOv }; }
  /** Accept a preset or a custom theme name; an unknown name is ignored. */
  setTheme(name) {
    if (!this.themeObject(this.name, name)) return;
    this.themeName = name; this.themeOv = {}; this._persistLibraryState(); this.refreshNow();
  }
  setThemeOverride(key, value) {
    if (this.isCustomTheme(this.themeName)) {
      // A custom theme is the user's own: the edit goes into the stored
      // theme itself (and is persisted), not into a transient override.
      this.customThemes[this.name][this.themeName][key] = value;
      this._persistCustomThemes();
    } else {
      this.themeOv[key] = value;
    }
    this._persistLibraryState();
    this.refresh();
  }
  resetTheme() { this.themeOv = {}; this._persistLibraryState(); this.refreshNow(); }

  /** The current template as a payload other modes understand:
   *  { template, data, theme } with the theme merged (preset/custom + overrides). */
  getTemplateContext() {
    if (!this.data) this.load(this.name);
    return { template: this.name, data: clone(this.data), theme: this.getTheme() };
  }

  build(name = this.name, data = this.data, themeName = this.themeName, ov = this.themeOv) {
    const t = Folio.template(name);
    const opts = { fontRegistry: registry };
    const base = themeName ? this.themeObject(name, themeName) : undefined;
    if (base) opts.theme = { ...base, ...ov };
    return Folio.fromTemplate(name, clone(data), opts);
  }
  /** SVG string of a template's first page, for gallery thumbnails. */
  templateSVG(name) {
    const t = Folio.template(name);
    return this.build(name, t.sample, Object.keys(t.themes || {})[0], {}).toSVG(0).replace(/^<\?xml[^>]*\?>\s*/, '');
  }

  refreshNow() {
    try {
      this.doc = this.build();
      this.stage.show(this.doc);
      this.emit('status', { text: `${Folio.template(this.name).title} · ${this.doc.pages.length} page(s)` });
      this.emit('change', { template: this.name });
    } catch (e) { this.stage.error(e); }
  }

  getDoc() { return this.doc || this.build(); }
  getPage() { return this.stage.page; }
  get slug() { return slugify(this.name); }
  toPDF() { return pdfBytes(this.getDoc()); }
  toSVG(page = this.stage.page, { live = false } = {}) { return svgBytes(this.getDoc(), page, { live }); }
  toSVGs({ live = false } = {}) { return svgsBytes(this.getDoc(), { live }); }
  toPNG(page = this.stage.page, scale = 2) { return pngBytes(this.getDoc(), page, scale); }
}
