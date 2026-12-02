// The centre stage: zoomable page view, paging, Design/PDF toggle and optional overlay layer.
// All queries are scoped to the studio root passed to the constructor, so several
// studios can live on one page.
const SVGNS = 'http://www.w3.org/2000/svg';
export class Stage {
  constructor(root) {
    this.root = root;
    this.paper = this.q('#paper'); this.host = this.q('#paperSvg'); this.scroll = this.q('#scroll'); this.frame = this.q('#pdfFrame'); this.banner = this.q('#banner');
    this.doc = null; this.page = 0; this.zoom = 1; this.fitMode = true; this.view = 'design'; this.w = 794; this.h = 1123; this.overlay = null;
    this.onZoom = null; this.onPage = null; this.pdfUrl = null;
    this.q('#zoomIn').onclick = () => this.setZoom(this.zoom * 1.2);
    this.q('#zoomOut').onclick = () => this.setZoom(this.zoom / 1.2);
    this.q('#zoomLabel').onclick = () => this.setZoom(1);
    this.q('#zoomFit').onclick = () => this.fit();
    this.q('#prevPage').onclick = () => this.setPage(this.page - 1);
    this.q('#nextPage').onclick = () => this.setPage(this.page + 1);
    this.q('#viewToggle').onclick = (e) => { const b = e.target.closest('button'); if (b) this.setView(b.dataset.view); };
    this.scroll.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, { passive: false });
    new ResizeObserver(() => { if (this.fitMode) this.fit(false); }).observe(this.q('#viewport'));
  }
  q(sel) { return this.root.querySelector(sel); }
  get pageCount() { return this.doc ? this.doc.pages.length : 1; }

  show(doc, { page } = {}) {
    this.doc = doc;
    if (page !== undefined) this.page = page;
    this.page = Math.max(0, Math.min(this.page, doc.pages.length - 1));
    this.banner.hidden = true;
    this.render();
  }
  render() {
    if (!this.doc) return;
    const p = this.doc.pages[this.page];
    this.q('#pageLabel').textContent = `${this.page + 1} / ${this.pageCount}`;
    if (this.view === 'pdf') { this.renderPdf(); return; }
    const svg = this.doc.toSVG(this.page, { textMode: 'path' });
    this.host.innerHTML = svg.replace(/^<\?xml[^>]*\?>\s*/, '');
    if (p.width !== this.w || p.height !== this.h) { this.w = p.width; this.h = p.height; if (this.overlay) this.overlay.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`); if (this.fitMode) { this.fit(false); } }
    this.applySize();
    this.onPage && this.onPage(this.page);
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
    this.view = v;
    this.root.querySelectorAll('#viewToggle button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    this.q('#scroll').hidden = v === 'pdf'; this.frame.hidden = v !== 'pdf';
    if (v === 'pdf') this.renderPdf(); else this.render();
  }
  setPage(i) { if (!this.doc) return; this.page = Math.max(0, Math.min(this.pageCount - 1, i)); this.render(); }
  setZoom(z, fromFit = false) {
    this.zoom = Math.max(0.1, Math.min(4, z));
    if (!fromFit) this.fitMode = false;
    this.applySize(); this.onZoom && this.onZoom(this.zoom);
  }
  fit(setMode = true) {
    if (setMode) this.fitMode = true;
    const cw = this.scroll.clientWidth - 80, ch = this.scroll.clientHeight - 80;
    if (cw > 0 && ch > 0) this.setZoom(Math.min(cw / this.w, ch / this.h, 2), true);
  }
  applySize() {
    this.paper.style.width = this.w * this.zoom + 'px'; this.paper.style.height = this.h * this.zoom + 'px';
    this.q('#zoomLabel').textContent = Math.round(this.zoom * 100) + '%';
  }
  ensureOverlay() {
    if (!this.overlay) {
      this.overlay = document.createElementNS(SVGNS, 'svg');
      this.overlay.setAttribute('class', 'overlay');
      this.overlay.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
      this.paper.append(this.overlay);
    }
    return this.overlay;
  }
  removeOverlay() { this.overlay?.remove(); this.overlay = null; }
  /** Client pointer position -> page coordinates (px). */
  toPage(ev) { const r = this.paper.getBoundingClientRect(); return { x: (ev.clientX - r.left) / this.zoom, y: (ev.clientY - r.top) / this.zoom }; }
  error(e) { this.banner.hidden = false; this.banner.textContent = (e && e.stack && e.message ? e.message : String(e)); console.error(e); }
  clearError() { this.banner.hidden = true; }
}
