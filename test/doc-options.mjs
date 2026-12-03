// Document options + presets + buildDoc pagination/validation (2.1.0).
// Pure Node; fonts are loaded from the filesystem into the shared
// registry so text can be measured.
import assert from 'node:assert/strict';
import { Folio } from '../vendor/folio-studio-js/src/index.js';
import { registry } from '../js/engine.js';
import { buildDoc, newProject, newElement } from '../js/model.js';
import { DOC_PRESETS, resolveDocOptions, validateProjectShape, summarizeConversionStats, FolioDocError } from '../js/doc-options.js';

new Folio({ fontRegistry: registry }).useDefaultFonts();

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('ok -', name); };

// ---- presets resolve exactly as specified ----
ok('presets have the specified values', () => {
  assert.deepEqual(DOC_PRESETS.strict, { validation: 'strict', pagination: 'auto', onOverflow: 'error', missingFont: 'error' });
  assert.deepEqual(DOC_PRESETS.lenient, { validation: 'lenient', pagination: 'auto', onOverflow: 'warn', missingFont: 'warn' });
  assert.deepEqual(DOC_PRESETS['single-page'], { validation: 'strict', pagination: 'off', onOverflow: 'error', missingFont: 'error' });
  assert.deepEqual(DOC_PRESETS.draft, { validation: 'lenient', pagination: 'off', onOverflow: 'clip', missingFont: 'warn' });
});
ok('default preset is strict', () => {
  assert.equal(resolveDocOptions({}).preset, 'strict');
  assert.equal(resolveDocOptions({}).pagination, 'auto');
});
ok('explicit options override the preset', () => {
  const o = resolveDocOptions({ preset: 'strict' }, { pagination: 'off' });
  assert.equal(o.pagination, 'off');
  assert.equal(o.onOverflow, 'error'); // the rest still comes from the preset
});
ok('unknown preset and invalid values throw FolioDocError', () => {
  assert.throws(() => resolveDocOptions({ preset: 'nope' }), (e) => e instanceof FolioDocError && e.code === 'validation');
  assert.throws(() => resolveDocOptions({}, { pagination: 'sometimes' }), (e) => e.code === 'validation');
});

// ---- project shape validation (P0-8) ----
ok('validateProjectShape rejects empty/missing pages', () => {
  assert.throws(() => validateProjectShape({ pages: [] }), (e) => e.code === 'project' && /no pages/.test(e.message));
  assert.throws(() => validateProjectShape({}), (e) => e.code === 'project');
  assert.throws(() => validateProjectShape({ pages: [{ elements: [] }, { background: null }] }), (e) => /page 2/.test(e.message));
  const p = newProject();
  assert.equal(validateProjectShape(p), p, 'a valid project should pass through unchanged');
});

// ---- helpers ----
const longTextProject = () => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('text', { x: 20, y: 20, w: 360, text: { content: 'Lorem ipsum dolor sit amet '.repeat(60), font: 'Poppins', size: 14 } })];
  return P;
};
const tableProject = (n = 40) => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('table', { x: 20, y: 20, w: 360, rows: Array.from({ length: n }, (_, i) => ({ a: 'Item ' + i, b: '1', c: '$5' })) })];
  return P;
};

// ---- auto-pagination splits text and tables across pages ----
ok('auto pagination splits a long text block across pages', () => {
  const r = buildDoc(longTextProject(), {});
  assert(r.doc.pages.length >= 3, `expected >=3 pages, got ${r.doc.pages.length}`);
  assert.equal(r.overflowed, false);
  assert.deepEqual(r.warnings, []);
});
ok('auto pagination splits a long table across pages', () => {
  const r = buildDoc(tableProject(), {});
  assert(r.doc.pages.length > 1, `expected >1 pages, got ${r.doc.pages.length}`);
});
ok('single-page preset throws on overflow instead of clipping', () => {
  assert.throws(() => buildDoc(longTextProject(), {}, { preset: 'single-page' }), (e) => e instanceof FolioDocError && e.code === 'overflow');
  assert.throws(() => buildDoc(tableProject(), {}, { preset: 'single-page' }), (e) => e.code === 'overflow');
});
ok('pagination off + onOverflow warn renders and marks overflowed', () => {
  const r = buildDoc(longTextProject(), {}, { preset: 'lenient', pagination: 'off' });
  assert.equal(r.doc.pages.length, 1);
  assert.equal(r.overflowed, true);
  assert(r.warnings.length >= 1, 'expected an overflow warning');
});
ok('pagination off + onOverflow clip renders silently', () => {
  const r = buildDoc(longTextProject(), {}, { preset: 'draft' });
  assert.equal(r.doc.pages.length, 1);
  assert.equal(r.overflowed, true);
  assert.deepEqual(r.warnings, []);
});
ok('a fitting document stays one page under every preset', () => {
  for (const preset of ['strict', 'lenient', 'single-page', 'draft']) {
    const P = newProject(400, 300);
    P.pages[0].elements = [newElement('text', { x: 20, y: 20, w: 300, text: { content: 'Short', font: 'Poppins', size: 14 } })];
    assert.equal(buildDoc(P, {}, { preset }).doc.pages.length, 1, preset);
  }
});

// ---- validation: strict throws, lenient coerces ----
const missingFieldProject = () => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('text', { x: 20, y: 20, w: 300, text: { content: 'Hello {{missingName}}!', font: 'Poppins', size: 14 } })];
  return P;
};
ok('strict throws on a missing bound data field; lenient coerces with a warning', () => {
  assert.throws(() => buildDoc(missingFieldProject(), {}, { preset: 'strict' }), (e) => e.code === 'validation');
  const r = buildDoc(missingFieldProject(), {}, { preset: 'lenient' });
  assert.equal(r.doc.pages.length, 1);
  assert(r.warnings.some(w => /missingName/.test(w)), 'expected a warning naming the field');
});
ok('strict throws on NaN data; lenient coerces', () => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('text', { x: 20, y: 20, w: 300, text: { content: 'Score {{score}}', font: 'Poppins', size: 14 } })];
  assert.throws(() => buildDoc(P, { score: NaN }, { preset: 'strict' }), (e) => e.code === 'validation');
  assert.equal(buildDoc(P, { score: NaN }, { preset: 'lenient' }).doc.pages.length, 1);
});
ok('a null bound only to an image never throws (it means "no image")', () => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('image', { x: 20, y: 20, w: 100, h: 100, src: '{{logo}}' })];
  assert.equal(buildDoc(P, { logo: null }, { preset: 'strict' }).doc.pages.length, 1);
});
ok('strict throws on a bad grade code; lenient coerces', () => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('text', { x: 20, y: 20, w: 300, text: { content: 'Grade {{grade}}', font: 'Poppins', size: 14 } })];
  assert.throws(() => buildDoc(P, { grade: 'Z' }, { preset: 'strict' }), (e) => e.code === 'validation');
  assert.equal(buildDoc(P, { grade: 'A+' }, { preset: 'strict' }).doc.pages.length, 1);
});

// ---- missing fonts ----
ok('strict throws on an unregistered font; lenient falls back with a warning', () => {
  const P = newProject(400, 300);
  P.pages[0].elements = [newElement('text', { x: 20, y: 20, w: 300, text: { content: 'Hi', font: 'NoSuchFontXYZ', size: 14 } })];
  assert.throws(() => buildDoc(P, {}, { preset: 'strict' }), (e) => e.code === 'missing-font');
  const r = buildDoc(P, {}, { preset: 'lenient' });
  assert(r.warnings.some(w => /NoSuchFontXYZ/.test(w)));
});

// ---- conversion stats summary (P1-18) ----
ok('summarizeConversionStats names what was dropped', () => {
  assert.equal(summarizeConversionStats({ converted: {}, dropped: {}, rebound: 0, static: 0 }), null);
  const s = summarizeConversionStats({ dropped: { 'non-horizontal-line': 3, 'pattern-fill': 1, 'unsupported-tag:foo': 2 }, gradientStrokes: 1 });
  assert(/3 non-horizontal line/.test(s) && /pattern fill/.test(s) && /unsupported <foo>/.test(s) && /gradient stroke/.test(s), s);
});

console.log(`doc-options OK — ${passed} checks passed`);
