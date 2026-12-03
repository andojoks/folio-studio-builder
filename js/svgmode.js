// SVG mode: edit SVG markup with {{placeholders}}, bind JSON data, preview live.
// Headless: an instance-bound controller. It owns the source/data state and the
// rendered document; the importer renders the editor and the data panel from
// the getters below and the 'change' event.
import { Folio, registry } from './engine.js';
import { pdfBytes, svgBytes, svgsBytes, pngBytes, slugify } from './export.js';
import { debounce, clone, templateKey } from './util.js';
import { rebindSvg } from './template-import.js';
import { sanitizeSvg } from './sanitize.js';

const BLANK = `<svg xmlns="http://www.w3.org/2000/svg" width="595" height="420" viewBox="0 0 595 420" font-family="Poppins">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#312e81"/><stop offset="1" stop-color="#7c3aed"/>
    </linearGradient>
  </defs>
  <rect width="595" height="420" fill="url(#bg)"/>
  <text x="297.5" y="130" text-anchor="middle" font-family="Playfair Display" font-size="44" font-weight="700" fill="#fff">{{title}}</text>
  <text x="60" y="210" inline-size="475" text-align="center" font-family="Lora" font-size="18" line-height="1.5" fill="#e0e7ff">{{body}}</text>
  {{#each tags}}
  <rect x="{{x}}" y="340" width="100" height="30" rx="15" fill="#fff" fill-opacity="0.18"/>
  <text x="{{cx}}" y="360" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">{{label | upper}}</text>
  {{/each}}
</svg>`;
const BLANK_DATA = { title: 'Hello, Folio', body: 'This is plain SVG. Text wraps inside inline-size, placeholders come from the Data tab, and the same markup converts straight to PDF.',
  tags: [{ x: 120, cx: 170, label: 'svg' }, { x: 247, cx: 297, label: 'pdf' }, { x: 375, cx: 425, label: 'json' }] };
const MENU_DATA = {
  restaurant: 'Maison Baobab', tagline: 'Contemporary African kitchen', footer: 'Please inform us of any allergies · Prices include tax',
  sections: [{ title: 'Starters', y: 230, ly: 240 }, { title: 'Mains', y: 450, ly: 460 }],
  items: [{ name: 'Ndolé Croquettes', price: 8.5, y: 276, dy: 294, desc: 'Crisp bitterleaf and peanut croquettes with a smoked pepper aioli.' },
    { name: 'Grilled Plantain Salad', price: 7, y: 340, dy: 358, desc: 'Charred plantain, avocado, pickled onion and a lime–ginger dressing, finished with toasted pumpkin seeds.' },
    { name: 'Braised Goat Pepper Soup', price: 9.5, y: 404, dy: 422, desc: 'Slow-cooked goat in a fragrant spice broth.' },
    { name: 'Poulet DG', price: 18, y: 496, dy: 514, desc: 'Free-range chicken sautéed with ripe plantain, carrots and green beans in a savoury tomato sauce.' },
    { name: 'Suya-Spiced Lamb Chops', price: 24, y: 560, dy: 578, desc: 'Marinated in yaji spice, flame-grilled and served with jollof rice and kachumbari.' }] };

export class SvgMode {
  id = 'svg';
  label = 'SVG';

  constructor(ctx) {
    this.stage = ctx.stage;
    this.events = ctx.events;
    this.src = null; this.data = null; this.name = 'svg-design'; this.doc = null; this.templateKey = null;
    this.rerun = debounce(() => this.run(), 250);
  }

  get emit() { return this.events.emit.bind(this.events); }

  activate(payload) {
    if (payload?.template) {
      const key = templateKey(payload.template, payload.theme);
      if (payload.force || key !== this.templateKey) this.loadTemplate(payload.template, payload.data, payload.theme);
      else if (payload.data !== undefined) this.setData(payload.data); // same template: sync data only, keep the user's SVG edits
    } else if (this.src === null) {
      this.src = BLANK; this.data = JSON.stringify(BLANK_DATA, null, 2);
    }
    this.run();
    this.stage.fit();
  }
  deactivate() {}

  getSource() { return this.src; }
  getData() { return this.data; }
  getName() { return this.name; }
  setSource(src) { this.src = src; this.rerun(); }
  setData(data) { this.data = typeof data === 'string' ? data : JSON.stringify(data, null, 2); this.rerun(); }
  loadBlank() { this.load(BLANK, BLANK_DATA, 'svg-design'); }
  /** Load a library template as live-text SVG (page 0 only — SVG mode is single-page).
   *  Returns { pageCount, shown } and toasts when later pages are dropped
   *  (P1-18) — the loss used to be silent. */
  loadTemplate(name, data, theme) {
    const fullData = { ...Folio.template(name).sample, ...clone(data || {}) };
    const doc = Folio.fromTemplate(name, fullData, { fontRegistry: registry, ...(theme ? { theme } : {}) });
    const svg = rebindSvg(svgBytes(doc, 0, { live: true, pretty: true }).replace(/^<\?xml[^>]*\?>\s*/, ''), fullData);
    this.load(svg, fullData, name);
    this.templateKey = templateKey(name, theme);
    if (doc.pages.length > 1) {
      this.emit('toast', { message: `SVG mode shows page 1 of ${doc.pages.length} — pages 2+ of “${name}” are not shown here. Open it in the Designer to see them all.` });
    }
    return { pageCount: doc.pages.length, shown: 1 };
  }
  async loadMenu() {
    const r = await fetch(new URL('../assets/menu.svg', import.meta.url));
    if (!r.ok) throw new Error(`Could not load the menu example (HTTP ${r.status})`);
    const t = await r.text();
    this.load(t, MENU_DATA, 'menu');
  }
  loadFile(content, name) {
    let data = {};
    try { data = JSON.parse(this.data || '{}'); } catch { /* keep {} */ }
    this.load(content, data, name);
  }
  load(src, data, name) {
    this.templateKey = null; // a directly loaded SVG is not "the template" any more
    this.src = src;
    this.data = JSON.stringify(data, null, 2);
    this.name = name;
    this.run();
    this.stage.fit();
  }

  run() {
    try {
      let data = {};
      try { data = JSON.parse(this.data || '{}'); } catch (e) { this.emit('status', { text: 'Data: ' + e.message }); }
      // P1-19: strip script/style/foreignObject/on*/javascript: from the
      // source before the engine parses it — a pasted or opened SVG must
      // not be able to smuggle script into the rendered output.
      this.doc = Folio.fromSVG(sanitizeSvg(this.src), data, { fontRegistry: registry, title: this.name });
      this.stage.show(this.doc);
      this.emit('status', { text: 'SVG template · ' + (this.src.length / 1024).toFixed(1) + ' KB source' });
      this.emit('change', { name: this.name });
    } catch (e) {
      // P1-23: clear the last good document — exports must not ship it.
      this.doc = null;
      this.stage.error(e);
    }
  }

  getDoc() {
    // P1-23: the re-parse used to be an unwrapped JSON.parse — bad data
    // JSON threw instead of failing cleanly. Fall back to {} and fail
    // loudly only when there is no successful run at all.
    if (!this.doc) {
      let data = {};
      try { data = JSON.parse(this.data || '{}'); } catch (e) { throw new Error(`Data JSON: ${e.message}`); }
      try { return Folio.fromSVG(sanitizeSvg(this.src), data, { fontRegistry: registry }); }
      catch (e) { throw new Error('No successful SVG run yet — fix the error shown in the banner before exporting. (' + e.message + ')'); }
    }
    return this.doc;
  }
  getPage() { return 0; }
  getSvgSource() { return this.src; }
  get slug() { return slugify(this.name); }
  toPDF() { return pdfBytes(this.getDoc()); }
  toSVG(page = 0, { live = false } = {}) { return svgBytes(this.getDoc(), page, { live }); }
  toSVGs({ live = false } = {}) { return svgsBytes(this.getDoc(), { live }); }
  toPNG(page = 0, scale = 2) { return pngBytes(this.getDoc(), page, scale); }
}
