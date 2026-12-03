// Code mode: edit a template module (any library template, or generated from
// the Designer) and run it live.
// Headless: an instance-bound controller. It owns the source/data/options
// state and the rendered document; the importer renders the editor and the
// data panel from the getters below and the 'change' event.
import { Folio, registry } from './engine.js';
import { pdfBytes, svgBytes, svgsBytes, pngBytes, slugify } from './export.js';
import { debounce } from './util.js';

const SKELETON = `// A Folio template: export default { title, description, sample, docOptions, render }
export default {
  title: 'My template',
  description: 'Starts here',
  docOptions: { size: 'A5', margin: 40 },
  sample: { heading: 'Hello from code', items: ['Fonts', 'Gradients', 'Layers'] },
  render(doc, d, options = {}) {
    const p = doc.addPage({ background: '#fffbeb' });
    const b = p.box;
    p.rect(0, 0, p.width, 110, { fill: p.linearGradient(['#b45309', '#f59e0b'], { angle: 120 }) });
    p.text(d.heading, b.x, 70, { font: 'Playfair Display', size: 34, bold: true, color: '#fff' });
    let y = 150;
    for (const item of d.items) {
      p.circle(b.x + 6, y - 5, 5, { fill: '#b45309' });
      p.text(item, b.x + 22, y, { size: 16, font: 'Lora' });
      y += 30;
    }
  }
};
`;
const TEMPLATE_BASE = new URL('../vendor/folio-studio-js/templates/', import.meta.url).href;
const rewrite = (src) => src.replace(/from\s+['"]\.\/([\w-]+\.js)['"]/g, (m, f) => `from '${TEMPLATE_BASE}${f}'`);

async function importDef(src) {
  const url = URL.createObjectURL(new Blob([rewrite(src)], { type: 'text/javascript' }));
  try {
    const mod = await import(url);
    if (!mod.default || typeof mod.default.render !== 'function') throw new Error('The module must `export default { …, render(doc, data, options) { … } }`');
    return mod.default;
  } finally { URL.revokeObjectURL(url); }
}

export class CodeMode {
  id = 'code';
  label = 'Code';

  constructor(ctx) {
    this.stage = ctx.stage;
    this.events = ctx.events;
    this.source = null; this.templateLabel = 'skeleton'; this.data = '{}'; this.options = '{}';
    this.doc = null; this.def = null;
    this.rerun = debounce(() => this.run(), 500);
  }

  get emit() { return this.events.emit.bind(this.events); }

  async activate(payload) {
    if (payload?.template || payload?.source) await this.load(payload);
    else if (this.source) await this.run();
    else await this.load({ template: 'certificate' });
    this.stage.fit();
  }
  deactivate() {}

  getSource() { return this.source; }
  getLabel() { return this.templateLabel; }
  getName() { return this.templateLabel; }
  getData() { return this.data; }
  getOptions() { return this.options; }
  getTemplates() { return Folio.templates.map(t => t.name); }
  setSource(src) { this.source = src; this.rerun(); }
  setData(data) { this.data = typeof data === 'string' ? data : JSON.stringify(data, null, 2); this.rerun(); }
  setOptions(opts) { this.options = typeof opts === 'string' ? opts : JSON.stringify(opts, null, 2); this.rerun(); }
  loadSkeleton() { return this.load({ source: SKELETON, label: 'skeleton' }); }

  async load(p) {
    if (p.template) {
      // P1-20: a 404 used to return the server's HTML error page, which
      // then failed inside importDef with a confusing error — and the
      // rejection was unhandled in app.js go(). Check the status first.
      const r = await fetch(`${TEMPLATE_BASE}${p.template}.js`);
      if (!r.ok) throw new Error(`Could not load template "${p.template}" (HTTP ${r.status})`);
      this.source = await r.text();
      this.templateLabel = p.template;
      const def = await importDef(this.source);
      this.data = JSON.stringify(p.data || def.sample || {}, null, 2);
      this.options = JSON.stringify(p.theme ? { theme: p.theme } : {}, null, 2);
    } else {
      this.source = p.source; this.templateLabel = p.label || 'custom';
      this.data = JSON.stringify(p.data || {}, null, 2); this.options = '{}';
    }
    await this.run();
    this.stage.fit();
  }
  async loadTemplate(name) { return this.load({ template: name }); }
  async loadSource(source, label, data) { return this.load({ source, label, data }); }

  async run() {
    try {
      const parse = (txt, what) => { try { return JSON.parse(txt || '{}'); } catch (e) { throw new Error(`${what} JSON: ${e.message}`); } };
      const def = await importDef(this.source);
      this.def = def;
      const data = { ...(def.sample || {}), ...parse(this.data, 'Data') };
      const options = parse(this.options, 'Options');
      const doc = new Folio({ ...(def.docOptions || {}), fontRegistry: registry, ...options });
      def.render(doc, data, options);
      this.doc = doc;
      this.stage.show(doc);
      this.emit('status', { text: `${def.title || 'template'} · ${doc.pages.length} page(s) · ran OK` });
      this.emit('change', { label: this.templateLabel });
    } catch (e) {
      // P1-23: clear the last good document — exports must not ship it.
      this.doc = null; this.def = null;
      this.stage.error(e);
      this.emit('status', { text: 'Error — see banner' });
    }
  }

  getDoc() {
    if (!this.doc) throw new Error('No successful Code run yet — fix the error shown in the banner before exporting.');
    return this.doc;
  }
  getPage() { return this.stage.page; }
  getTemplateSource() { return this.source; }
  get slug() { return slugify(this.def?.title || this.templateLabel); }
  toPDF() { return pdfBytes(this.getDoc()); }
  toSVG(page = this.stage.page, { live = false } = {}) { return svgBytes(this.getDoc(), page, { live }); }
  toSVGs({ live = false } = {}) { return svgsBytes(this.getDoc(), { live }); }
  toPNG(page = this.stage.page, scale = 2) { return pngBytes(this.getDoc(), page, scale); }
}
