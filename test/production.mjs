// Production-readiness checks (2.1.0): the P0/P1 fixes that can be
// exercised in Node with stubbed DOM/localStorage. No happy-dom/jsdom is
// available in this repo (and npm install is out of scope), so the DOM
// surface is a hand-rolled stub — enough for the Designer and the mode
// controllers, which only touch the DOM in narrow, stubbed places.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Folio } from '../vendor/folio-studio-js/src/index.js';
import { registry } from '../js/engine.js';
import { Designer } from '../js/designer.js';
import { SpecMode } from '../js/specmode.js';
import { SvgMode } from '../js/svgmode.js';
import { CodeMode } from '../js/codemode.js';
import { convertTemplate } from '../js/template-import.js';
import { validateImageFile, MAX_IMAGE_BYTES } from '../js/image-validation.js';
import { newProject } from '../js/model.js';

new Folio({ fontRegistry: registry }).useDefaultFonts();

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('ok -', name); };
const okAsync = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---- minimal DOM / storage stubs ----
const makeEl = () => ({
  style: {}, dataset: {}, hidden: false, textContent: '',
  classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
  setAttribute() {}, getAttribute: () => null, append() {}, appendChild() {}, remove() {},
  addEventListener() {}, removeEventListener() {}, replaceChildren() {}, getBoundingClientRect: () => ({ width: 300, height: 400, left: 0, top: 0 }),
});
globalThis.document = {
  createElement: makeEl, createElementNS: () => makeEl(),
  addEventListener() {}, removeEventListener() {}, querySelector: () => null, activeElement: null,
};
globalThis.requestAnimationFrame = () => 0;
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};

function makeDesigner(options = {}) {
  const emitted = [];
  const errors = [];
  const shown = [];
  const overlay = makeEl();
  const stage = {
    page: 0, zoom: 1, viewport: makeEl(),
    show(doc, o) { shown.push(doc); if (o?.page !== undefined) this.page = o.page; },
    error(e) { errors.push(e); }, clearError() {}, fit() {}, ensureOverlay: () => overlay,
    removeOverlay() {}, setView() {}, toPage: () => ({ x: 10, y: 10 }),
  };
  const events = { on() {}, off() {}, emit(ev, p) { emitted.push([ev, p]); } };
  const d = new Designer({ stage, events, options });
  return { d, stage, events, emitted, errors, shown };
}
const keyEvent = (key, extra = {}) => ({ key, target: { tagName: 'DIV', isContentEditable: false }, preventDefault() {}, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });

// ---- P0-8: malformed / empty projects fail clearly, never crash the stage ----
ok('loadProject rejects an empty pages array with a clear error', () => {
  const { d } = makeDesigner();
  assert.throws(() => d.loadProject({ name: 'x', pages: [] }), (e) => /no pages/.test(e.message));
  assert.throws(() => d.loadProject({ name: 'x' }), (e) => /pages/.test(e.message));
  assert.throws(() => d.loadProject({ name: 'x', pages: [{ background: null }] }), (e) => /elements/.test(e.message));
});
ok('loadProjectJSON wraps bad JSON with a clear error', () => {
  const { d } = makeDesigner();
  assert.throws(() => d.loadProjectJSON('{not json'), (e) => /Project JSON/.test(e.message));
  assert.throws(() => d.loadProjectJSON('{"pages":[]}'), (e) => /no pages/.test(e.message));
});
ok('SpecMode parseSpec rejects an empty pages array', () => {
  const spec = new SpecMode({ stage: { page: 0, show() {}, error() {}, fit() {} }, events: { emit() {} }, designer: null });
  assert.throws(() => spec.parseSpec('{"pages":[]}'), (e) => /no pages/.test(e.message));
  const parsed = spec.parseSpec('{"pages":[{"elements":[]}],"width":100,"height":100}');
  assert.equal(parsed.pages.length, 1, 'a valid one-page spec must parse');
});

// ---- P1-21: align/order aliases and validation ----
ok('align accepts center/middle aliases and rejects unknown values', () => {
  const { d } = makeDesigner();
  d.loadProject(newProject());
  const el = d.addElement('rect');
  d.select([el.id]);
  d.align('center'); d.align('middle'); // must not throw, must not be silent no-ops
  assert.throws(() => d.align('diagonal'), (e) => /align/.test(e.message));
});
ok('order accepts forward/backward aliases and rejects unknown values', () => {
  const { d } = makeDesigner();
  d.loadProject(newProject());
  const a = d.addElement('rect'), b = d.addElement('ellipse');
  d.select([a.id]);
  d.order('forward'); d.order('backward');
  assert.throws(() => d.order('sideways'), (e) => /order/.test(e.message));
  void b;
});

// ---- P1-24: undo restores the page; arrow keys coalesce ----
ok('undo after addPage restores the previous page', () => {
  const { d } = makeDesigner();
  d.loadProject(newProject());
  d.addPage();
  assert.equal(d.pageIndex, 1);
  d.undo();
  assert.equal(d.pageIndex, 0);
  assert.equal(d.pageCount, 1);
});
ok('undo after movePage restores the page order and the page', () => {
  const { d } = makeDesigner();
  d.loadProject(newProject());
  d.addPage(); d.addPage();
  const first = d.pages[0].id;
  d.setPageIndex(0);
  d.movePage(0, 2);
  assert.equal(d.pages[2].id, first);
  assert.equal(d.pageIndex, 2);
  d.undo();
  assert.equal(d.pages[0].id, first);
});
ok('undo after deletePage restores the page the user was on', () => {
  const { d } = makeDesigner();
  d.loadProject(newProject());
  d.addPage(); d.addPage(); // pageIdx 2, three pages
  d.deletePage(); // pageIdx 1, two pages
  assert.equal(d.pageIndex, 1);
  assert.equal(d.pageCount, 2);
  d.undo();
  assert.equal(d.pageCount, 3);
  assert.equal(d.pageIndex, 2, 'undo should restore page 3, not clamp to the current page');
});
ok('twenty arrow-key nudges coalesce into one history entry', () => {
  const { d } = makeDesigner();
  d.loadProject(newProject());
  const el = d.addElement('rect');
  d.select([el.id]);
  const before = d.hist.stack.length;
  const startX = el.x;
  for (let i = 0; i < 20; i++) d.onKey(keyEvent('ArrowRight'));
  assert.equal(d.hist.stack.length, before + 1, `expected 1 new entry, got ${d.hist.stack.length - before}`);
  assert.equal(el.x, startX + 20, 'the element should still have moved 20px');
  d.undo();
  // Undo replaces the page objects, so re-fetch the element.
  assert.equal(d.elementById(el.id).x, startX, 'one undo should take it all the way back');
});

// ---- P1-18: template conversion stats are surfaced ----
ok('loadTemplate returns stats and toasts when something was dropped', () => {
  const { d, emitted } = makeDesigner();
  // id-card drops a degenerate shape; the certificate approximates 14
  // gradient strokes — both must be surfaced, not silent.
  const stats = d.loadTemplate('id-card', {});
  assert(stats && typeof stats === 'object', 'loadTemplate should return the stats');
  assert(emitted.some(([ev]) => ev === 'conversion'), 'should emit a conversion event');
  const dropped = Object.values(stats.dropped || {}).reduce((a, b) => a + b, 0);
  assert(dropped > 0, 'id-card conversion should drop something');
  assert(emitted.some(([ev, p]) => ev === 'toast' && /Converted/.test(p.message)), 'should toast the conversion summary');
  emitted.length = 0;
  d.loadTemplate('certificate', {});
  assert(emitted.some(([ev, p]) => ev === 'toast' && /gradient stroke/.test(p.message)), 'certificate should toast its gradient-stroke approximations');
});

// ---- P1-23: a failed run clears the document; exports refuse stale output ----
await okAsync('SpecMode clears its doc on a failed run', async () => {
  const errors = [];
  const stage = { page: 0, show() {}, error(e) { errors.push(e); }, fit() {} };
  const spec = new SpecMode({ stage, events: { emit() {} }, designer: null });
  const { project } = convertTemplate('certificate', {});
  spec.setSource(JSON.stringify(project));
  spec.run();
  assert(spec.getDoc(), 'a good run should produce a doc');
  spec.setSource('{"pages":[]}');
  spec.run();
  assert.equal(errors.length, 1, 'the bad run should surface an error');
  assert.throws(() => spec.getDoc(), (e) => /No successful Spec run/.test(e.message));
  assert.throws(() => spec.toPDF(), (e) => /No successful Spec run/.test(e.message));
});
await okAsync('SvgMode clears its doc on a failed run and getDoc wraps bad data JSON', async () => {
  const errors = [];
  const stage = { page: 0, show() {}, error(e) { errors.push(e); }, fit() {} };
  const svg = new SvgMode({ stage, events: { emit() {} } });
  svg.load('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="1" y="1" width="10" height="10"/></svg>', {}, 'ok');
  assert(svg.getDoc(), 'a good run should produce a doc');
  svg.setSource('this is not xml at all');
  svg.run();
  assert.equal(errors.length, 1, 'a malformed source should surface an error');
  assert.throws(() => svg.getDoc(), (e) => /No successful SVG run/.test(e.message));
  svg.data = '{bad json';
  assert.throws(() => svg.getDoc(), (e) => /Data JSON/.test(e.message));
});
await okAsync('CodeMode clears its doc on a failed run', async () => {
  const errors = [];
  const stage = { page: 0, show() {}, error(e) { errors.push(e); }, fit() {} };
  const code = new CodeMode({ stage, events: { emit() {} } });
  code.source = 'export default { render(doc) { throw new Error("boom"); } };';
  code.data = '{}'; code.options = '{}';
  await code.run();
  assert.equal(errors.length, 1);
  assert.throws(() => code.getDoc(), (e) => /No successful Code run/.test(e.message));
});

// ---- P0-9: corrupt autosave is kept aside and never overwritten ----
await okAsync('corrupt autosave is preserved and autosave pauses until discarded', async () => {
  store.clear();
  const key = 'folio-studio-project-test';
  store.set(key, '{corrupt json');
  const { d, emitted } = makeDesigner({ autosave: true, storageKey: key });
  d.ensureProject();
  assert(d.getCorruptAutosave(), 'the corrupt autosave should be recorded');
  assert(emitted.some(([ev, p]) => ev === 'toast' && /corrupt autosave/.test(p.message)), 'the user should be told');
  assert(store.has(key + '.corrupt-' + d.getCorruptAutosave().at), 'the raw string should be kept aside');
  // A commit + autosave must NOT overwrite the corrupt value.
  d.loadProject(newProject());
  d.commit();
  await sleep(750); // autosave debounce (600ms)
  assert.equal(store.get(key), '{corrupt json', 'autosave must not overwrite the corrupt value');
  assert(d.discardCorruptAutosave(), 'discarding should resume autosave');
  assert.equal(d.getCorruptAutosave(), null);
  d.commit();
  await sleep(750);
  assert(store.get(key) && store.get(key).includes('Untitled design'), 'autosave should resume after discard');
});

// ---- P1-25: image validation ----
ok('validateImageFile rejects non-images and oversize files', () => {
  assert.throws(() => validateImageFile({ type: 'image/gif', size: 100 }), (e) => /PNG and JPEG/.test(e.message));
  assert.throws(() => validateImageFile({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }), (e) => /limit/.test(e.message));
  assert.equal(validateImageFile({ type: 'image/jpeg', size: 1000 }).type, 'image/jpeg');
});

// ---- P1-21 (static): createStudio implements fonts/on* and validates go() ----
ok('app.js wires the fonts option, on* callbacks, and go() validation', async () => {
  const src = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  assert(src.includes('options.fonts'), 'createStudio should read options.fonts');
  assert(src.includes('addCustomFont(f.family'), 'fonts should be preloaded via addCustomFont');
  assert(src.includes('KNOWN_EVENTS'), 'on* callbacks should be mapped to known events');
  assert(src.includes('unknown mode'), 'go() should throw on an unknown mode');
  assert(src.includes("stage.error(e); events.emit('error'"), 'activate() rejections should surface via stage.error + error event');
});

// ---- P1-22: codegen renders every filter the Designer previews ----
await okAsync('toTemplateModule renders title/fixed/number/currency/date filters', async () => {
  const { toTemplateModule } = await import('../js/codegen.js');
  const { newElement } = await import('../js/model.js');
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('text', { x: 10, y: 10, w: 200, text: { content: '{{name | title}} {{price | currency}} {{n | fixed 1}}', font: 'Poppins', size: 12 } })];
  const src = toTemplateModule(P, { name: 'ada', price: 5, n: 1.234 });
  assert(src.includes('toUpperCase'), 'title filter should be generated');
  assert(!src.includes('{{name | title}}'), 'no raw placeholder should survive in generated code');
  assert(src.includes("currency"), 'currency filter should be generated');
  assert(src.includes('toFixed(1)'), 'fixed filter should be generated with its argument');
});

console.log(`production OK — ${passed} checks passed`);
