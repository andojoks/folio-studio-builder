// Spec mode: view and edit the designer project JSON (the spec) and run it live.
// Headless: an instance-bound controller. It owns the source state and the
// rendered document; the importer renders the editor from the getters below
// and the 'change' event. The spec is the same JSON the PHP port's
// Spec::buildDoc consumes, so the tab doubles as a demonstration of that format.
import { buildDoc, newProject } from './model.js';
import { validateProjectShape } from './doc-options.js';
import { pdfBytes, svgBytes, svgsBytes, pngBytes, slugify } from './export.js';
import { debounce } from './util.js';

export class SpecMode {
  id = 'spec';
  label = 'Spec';

  constructor(ctx) {
    this.stage = ctx.stage;
    this.events = ctx.events;
    this.designer = ctx.designer || null;
    this.source = null; this.synced = null;
    this.doc = null; this.project = null;
    this.rerun = debounce(() => this.run(), 500);
  }

  get emit() { return this.events.emit.bind(this.events); }

  activate() {
    // Show the Designer's current project. Reload only when it changed since
    // the last sync, so the user's spec edits survive tab switches; a changed
    // project (a template selected, an element edited) refreshes the spec.
    const current = this.currentSpec();
    if (current && current !== this.synced) { this.source = current; this.synced = current; }
    if (this.source) this.run();
    this.stage.fit();
  }
  deactivate() {}

  currentSpec() {
    try {
      // Make sure the Designer has a project before reading it, so the Spec
      // tab shows the real project (not a blank one) on its first open.
      if (this.designer) this.designer.ensureProject?.();
      const project = this.designer?.project || newProject();
      return JSON.stringify(project, null, 2);
    } catch {
      return null;
    }
  }

  getSource() { return this.source; }
  getName() { return this.project?.name || 'spec'; }
  setSource(src) { this.source = src; this.rerun(); }

  parseSpec(text, what = 'Spec') {
    let project;
    try { project = JSON.parse(text || '{}'); } catch (e) { throw new Error(`${what} JSON: ${e.message}`); }
    // P0-8: validate the shape, not just that `pages` is an array — an
    // empty pages array used to pass and then crash the stage.
    validateProjectShape(project, what);
    return project;
  }

  run() {
    try {
      const project = this.parseSpec(this.source);
      const doc = buildDoc(project, project.data || {}).doc;
      this.project = project;
      this.doc = doc;
      this.stage.show(doc);
      this.emit('status', { text: `${project.name || 'spec'} · ${doc.pages.length} page(s) · ran OK` });
      this.emit('change', { label: 'spec' });
    } catch (e) {
      // P1-23: clear the last good document — exports must not ship it.
      this.doc = null;
      this.stage.error(e);
      this.emit('status', { text: 'Error — see banner' });
    }
  }

  /** Push the current spec into the Designer (replaces its project). Throws
   *  on invalid JSON so the caller can show the error. */
  applyToDesigner() {
    if (!this.designer) throw new Error('No designer to apply to');
    const project = this.parseSpec(this.source);
    this.designer.loadProject(project);
    this.synced = this.currentSpec();
    this.emit('change', { label: 'spec' });
  }

  getDoc() {
    if (!this.doc) throw new Error('No successful Spec run yet — fix the error shown in the banner before exporting.');
    return this.doc;
  }
  getPage() { return this.stage.page; }
  get slug() { return slugify(this.project?.name || 'spec'); }
  toPDF() { return pdfBytes(this.getDoc()); }
  toSVG(page = this.stage.page, { live = false } = {}) { return svgBytes(this.getDoc(), page, { live }); }
  toSVGs({ live = false } = {}) { return svgsBytes(this.getDoc(), { live }); }
  toPNG(page = this.stage.page, scale = 2) { return pngBytes(this.getDoc(), page, scale); }
}
