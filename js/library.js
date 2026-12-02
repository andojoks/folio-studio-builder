// Library mode: pick a bundled template, edit its data and theme, preview live.
// Headless: an instance-bound controller. It owns the template/data/theme
// state and the rendered document; the importer renders the gallery, the data
// form and the theme controls from the getters below and the 'change' event.
import { Folio, registry } from './engine.js';
import { pdfBytes, svgBytes, svgsBytes, pngBytes, slugify } from './export.js';
import { debounce, clone } from './util.js';

export class Library {
  id = 'library';
  label = 'Library';

  constructor(ctx) {
    this.stage = ctx.stage;
    this.events = ctx.events;
    this.name = 'certificate';
    this.data = null; this.themeName = null; this.themeOv = {}; this.doc = null;
    this.refresh = debounce(() => this.refreshNow(), 90);
  }

  get emit() { return this.events.emit.bind(this.events); }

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
    this.data = clone(t.sample);
    this.themeName = Object.keys(t.themes || {})[0] || null;
    this.themeOv = {};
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
  setData(data) { this.data = data; this.refresh(); }
  touch() { this.refresh(); }
  resetData() { this.load(this.name); this.refreshNow(); }
  getThemeName() { return this.themeName; }
  getThemeOverrides() { return { ...this.themeOv }; }
  setTheme(name) { this.themeName = name; this.themeOv = {}; this.refreshNow(); }
  setThemeOverride(key, value) { this.themeOv[key] = value; this.refresh(); }
  resetTheme() { this.themeOv = {}; this.refreshNow(); }

  /** The current template as a payload other modes understand:
   *  { template, data, theme } with the theme merged (preset + overrides). */
  getTemplateContext() {
    if (!this.data) this.load(this.name);
    const t = Folio.template(this.name);
    const theme = this.themeName && t.themes
      ? { ...t.themes[this.themeName], ...this.themeOv }
      : undefined;
    return { template: this.name, data: clone(this.data), theme };
  }

  build(name = this.name, data = this.data, themeName = this.themeName, ov = this.themeOv) {
    const t = Folio.template(name);
    const opts = { fontRegistry: registry };
    if (themeName && t.themes) opts.theme = { ...t.themes[themeName], ...ov };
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
