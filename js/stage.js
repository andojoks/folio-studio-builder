// The centre stage: the viewport the Folio engine renders into.
//
// Headless: the stage builds its own viewport DOM inside the container the
// importer passes (Google Maps style) and exposes zoom / paging / view as
// methods. It never queries or touches anything outside its container, and it
// owns no buttons, labels or other chrome — state changes are emitted so the
// importer's UI can reflect them. The layout-critical styles are set inline;
// the visual look comes from the importer's stylesheet.
//
// Every SVG string is passed through sanitizeSvg() (js/sanitize.js) before
// it reaches innerHTML: engine-produced SVG can carry a user-supplied
// <script>/<style>/<foreignObject> or on*/javascript: attribute verbatim
// (verified by PoC, test/svg-sanitize.mjs), and innerHTML would execute it
// in the studio origin.
import { sanitizeSvg } from './sanitize.js';

const SVGNS = 'http://www.w3.org/2000/svg';

export class Stage {
  constructor(container, emit) {
    this.container = container;
    this.emit = emit || (() => {});
    this.doc = null; this.page = 0; this.zoom = 1; this.fitMode = true; this.view = 'design';
    this.w = 794; this.h = 1123; this.overlay = null; this.pdfUrl = null;

    const viewport = document.createElement('div');
    viewport.className = 'viewport';
    Object.assign(viewport.style, { position: 'relative', flex: '1', minHeight: '0' });
    const scroll = document.createElement('div');
    scroll.className = 'scroll';
    Object.assign(scroll.style, { position: 'absolute', inset: '0', overflow: 'auto', display: 'grid', padding: '36px' });
    const paper = document.createElement('div');
    paper.className = 'paper';
    Object.assign(paper.style, { position: 'relative', margin: 'auto', background: '#fff' });
    const host = document.createElement('div');
    host.className = 'paper-svg';
    Object.assign(host.style, { position: 'absolute', inset: '0' });
    paper.append(host);
    scroll.append(paper);
    const frame = document.createElement('iframe');
    frame.className = 'pdf-frame';
    frame.hidden = true;
    frame.title = 'PDF preview';
    Object.assign(frame.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0' });
    const banner = document.createElement('div');
    banner.className = 'banner';
    banner.hidden = true;
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');
    Object.assign(banner.style, { position: 'absolute', left: '16px', right: '16px', top: '12px', zIndex: '5' });
    const loading = document.createElement('div');
    loading.className = 'loading';
    loading.textContent = 'Loading fonts…';
    Object.assign(loading.style, { position: 'absolute', inset: '0', display: 'grid', placeItems: 'center', zIndex: '9' });
    viewport.append(scroll, frame, banner, loading);
    container.append(viewport);
    this.viewport = viewport; this.scroll = scroll; this.paper = paper; this.host = host;
    this.frame = frame; this.banner = banner; this.loading = loading;

    this.scroll.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }
    }, { passive: false });
    this.ro = new ResizeObserver(() => { if (this.fitMode) this.fit(false); });
    this.ro.observe(this.viewport);
  }

  get pageCount() { return this.doc ? this.doc.pages.length : 1; }

  /** Show a document, optionally jumping to a page. */
  show(doc, { page } = {}) {
    this.doc = doc;
    if (page !== undefined) this.page = page;
    this.page = Math.max(0, Math.min(this.page, doc.pages.length - 1));
    this.banner.hidden = true;
    this.render();
  }

  render() {
    if (!this.doc) return;
    // P0-8: a document with no pages (e.g. from an empty spec) used to
    // throw an uncaught TypeError reading p.width of undefined.
    const p = this.doc.pages[this.page];
    if (!p) { this.error(new Error('Document has no pages — nothing to render')); return; }
    if (this.view === 'pdf') { this.renderPdf(); return; }
    const svg = this.doc.toSVG(this.page, { textMode: 'path' });
    this.host.innerHTML = sanitizeSvg(svg.replace(/^<\?xml[^>]*\?>\s*/, ''));
    if (p.width !== this.w || p.height !== this.h) {
      this.w = p.width; this.h = p.height;
      if (this.overlay) this.overlay.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
      if (this.fitMode) this.fit(false);
    }
    this.applySize();
    this.emit('page', { page: this.page, pageCount: this.pageCount });
  }

  renderPdf() {
    try {
      const bytes = this.doc.toPDF();
      if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl);
      this.pdfUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      this.frame.src = this.pdfUrl + '#toolbar=1&navpanes=0';
    } catch (e) { this.error(e); }
  }

  setView(v) {
    if (v !== 'design' && v !== 'pdf') return;
    this.view = v;
    this.scroll.hidden = v === 'pdf'; this.frame.hidden = v !== 'pdf';
    if (v === 'pdf') this.renderPdf(); else this.render();
    this.emit('view', { view: v });
  }

  setPage(i) {
    if (!this.doc) return;
    this.page = Math.max(0, Math.min(this.pageCount - 1, i));
    this.render();
  }

  setZoom(z, fromFit = false) {
    this.zoom = Math.max(0.1, Math.min(8, z)); // documented range 0.1–8 (P1-21; was 0.1–4)
    if (!fromFit) this.fitMode = false;
    this.applySize();
    this.emit('zoom', { zoom: this.zoom });
  }

  fit(setMode = true) {
    if (setMode) this.fitMode = true;
    const cw = this.scroll.clientWidth - 80, ch = this.scroll.clientHeight - 80;
    if (cw > 0 && ch > 0) this.setZoom(Math.min(cw / this.w, ch / this.h, 2), true);
  }

  applySize() {
    this.paper.style.width = this.w * this.zoom + 'px';
    this.paper.style.height = this.h * this.zoom + 'px';
  }

  /** The transparent SVG layer the Designer draws selection/handles on. */
  ensureOverlay() {
    if (!this.overlay) {
      this.overlay = document.createElementNS(SVGNS, 'svg');
      this.overlay.setAttribute('class', 'overlay');
      this.overlay.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
      Object.assign(this.overlay.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', touchAction: 'none' });
      this.paper.append(this.overlay);
    }
    return this.overlay;
  }
  removeOverlay() { this.overlay?.remove(); this.overlay = null; }

  /** Client pointer position -> page coordinates (px). */
  toPage(ev) {
    const r = this.paper.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / this.zoom, y: (ev.clientY - r.top) / this.zoom };
  }

  /** Show (text) or hide (null) the loading cover. */
  setLoading(text) {
    if (text == null) { this.loading.hidden = true; return; }
    this.loading.textContent = text; this.loading.hidden = false;
  }

  error(e) {
    this.banner.hidden = false;
    this.banner.textContent = (e && e.stack && e.message ? e.message : String(e));
    console.error(e);
    this.emit('error', { error: e });
  }
  clearError() { this.banner.hidden = true; }

  destroy() {
    this.ro.disconnect();
    if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl);
    this.viewport.remove();
  }
}
