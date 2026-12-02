// Spec-mode check: the Spec tab's controller must load the Designer project's
// JSON, run an edited spec live, reject bad specs, and push a spec into the
// Designer. Pure Node: the stage, events and designer are stubs — no DOM.
// Run: node test/spec-check.mjs (wired into `npm test`).
import assert from 'node:assert/strict';
import { SpecMode } from '../js/specmode.js';
import { convertTemplate } from '../js/template-import.js';
import { parseXML } from '../vendor/folio-studio-js/src/index.js';
import { svgBytes } from '../js/export.js';

function makeStubs(project) {
  const shown = [], errors = [], emitted = [];
  const stage = {
    page: 0,
    show(doc) { shown.push(doc); },
    error(e) { errors.push(e); },
    fit() {},
  };
  const events = { emit(ev, payload) { emitted.push([ev, payload]); } };
  let loaded = null;
  const designer = {
    project,
    toProjectJSON() { return JSON.stringify(project, null, 2); },
    loadProject(p) { loaded = p; },
  };
  return { stage, events, designer, shown, errors, emitted, get loaded() { return loaded; } };
}
function textsOf(doc) {
  const root = parseXML(svgBytes(doc, 0, { live: true }));
  const out = [];
  const walk = (el) => {
    if (typeof el === 'string') return;
    if (el.tag === 'text') out.push((el.text || '').replace(/\s+/g, ' ').trim());
    for (const c of el.children || []) walk(c);
  };
  walk(root);
  return out.filter(Boolean);
}

const { project } = convertTemplate('certificate', {});
const s = makeStubs(project);
const spec = new SpecMode({ stage: s.stage, events: s.events, designer: s.designer });

// 1. activate() loads the Designer's project as the spec and runs it.
spec.activate();
assert.equal(typeof spec.getSource(), 'string', 'activate should set a spec source');
assert(spec.getSource().includes('"certificate"') || spec.getSource().includes('Certificate'), 'spec source should be the certificate project');
assert.equal(s.shown.length, 1, 'activate should show a doc');
assert(textsOf(s.shown[0]).includes('Amara Nkemelu'), 'spec doc should contain the recipient');
assert.equal(s.errors.length, 0, 'activate should not error');

// 2. Editing the spec changes the built doc. (The converter rebinds the
// recipient text to {{recipient}}, so the content is a binding, not the name.)
const edited = JSON.parse(spec.getSource());
const textEl = edited.pages[0].elements.find(e => e.type === 'text' && /recipient/.test(e.text.content));
assert(textEl, 'spec should have a text element bound to the recipient');
textEl.text.content = '{{recipient}}';
edited.data.recipient = 'Test Person';
spec.setSource(JSON.stringify(edited, null, 2));
spec.run(); // (setSource debounces; run directly for the check)
assert(textsOf(s.shown[s.shown.length - 1]).includes('Test Person'), 'edited spec should build a doc with the new text');
assert(!textsOf(s.shown[s.shown.length - 1]).includes('Amara Nkemelu'), 'edited spec should no longer contain the old text');

// 3. activate() keeps spec edits when the Designer project hasn't changed…
spec.activate();
assert(spec.getSource().includes('Test Person'), 'activate should keep spec edits when the project is unchanged');
// …and reloads when the Designer project changes.
const { project: invoice } = convertTemplate('invoice', {});
s.designer.project = invoice;
spec.activate();
assert(spec.getSource().includes('Invoice') || spec.getSource().includes('invoice'), 'activate should reload the spec when the project changes');
assert(textsOf(s.shown[s.shown.length - 1]).some(t => /7,660/.test(t)), 'reloaded spec should build the invoice doc');

// 4. Bad specs are rejected with a clear error, not a crash.
spec.setSource('{ not json');
spec.run();
assert.equal(s.errors.length, 1, 'invalid JSON should report an error');
assert.match(s.errors[0].message, /JSON/, 'invalid JSON error should mention JSON');
spec.setSource(JSON.stringify({ name: 'no pages' }));
spec.run();
assert.equal(s.errors.length, 2, 'a spec without pages should report an error');
assert.match(s.errors[1].message, /pages/, 'missing-pages error should mention pages');

// 5. applyToDesigner() pushes the spec into the Designer.
spec.setSource(JSON.stringify(edited, null, 2));
spec.applyToDesigner();
assert(s.loaded && s.loaded.data.recipient === 'Test Person', 'applyToDesigner should load the spec project into the Designer');
assert.throws(() => { spec.setSource('{ bad'); spec.applyToDesigner(); }, /JSON/, 'applyToDesigner should throw on invalid JSON');

// 6. First open: when the Designer has no project yet, the Spec tab makes
// the Designer load its initial project instead of showing a blank one.
{
  const shown = [], errors = [], emitted = [];
  const stage = { page: 0, show(doc) { shown.push(doc); }, error(e) { errors.push(e); }, fit() {} };
  const events = { emit(ev, payload) { emitted.push([ev, payload]); } };
  let project = null;
  const designer = {
    get project() { return project; },
    ensureProject() { if (!project) project = convertTemplate('letter', {}).project; },
    toProjectJSON() { return JSON.stringify(project, null, 2); },
    loadProject(p) { project = p; },
  };
  const lazy = new SpecMode({ stage, events, designer });
  lazy.activate();
  assert(project, 'activate should make the Designer load a project');
  assert(!lazy.getSource().includes('Untitled design'), 'first-open spec should be the real project, not a blank one');
  assert(lazy.getSource().includes('letter') || lazy.getSource().includes('Letter'), 'first-open spec should be the letter project');
  assert.equal(errors.length, 0, 'first-open activate should not error');
}

// 7. The spec never carries the Designer's autosave bookkeeping.
assert(!spec.getSource().includes('templateKey') && !spec.getSource().includes('lastTemplateKey'), 'spec should not contain templateKey/lastTemplateKey bookkeeping');

console.log('spec-check: all assertions passed');
