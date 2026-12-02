// Smoke test for @andojoks/folio-studio-builder. Run: npm test (after npm install).
// Checks the vendored engine renders, that no studio file still references the
// old local folio/ copy, and that the mount API is in place.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Folio } from '../vendor/folio-studio-js/src/index.js';

// 1. The vendored engine (the copy the studio actually loads in the browser) renders.
const doc = Folio.fromTemplate('invoice');
const pdf = doc.toPDF();
assert(pdf.length > 1000, 'vendored engine should render a PDF');
assert(Buffer.from(pdf.subarray(0, 5)).toString() === '%PDF-', 'vendored PDF should start with %PDF-');

// 2. No studio file may reference the old local folio/ copy.
for (const f of await readdir(new URL('../js/', import.meta.url))) {
  const src = await readFile(new URL(`../js/${f}`, import.meta.url), 'utf8');
  assert(!src.includes('../folio/'), `${f} still references ../folio/`);
}

// 3. The mount API and the import map are in place.
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
assert(html.includes('"@andojoks/folio-studio-js": "./vendor/folio-studio-js/src/index.js"'), 'import map should point at the vendored engine');
assert(html.includes('createStudio'), 'sample page should mount with createStudio');
const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
assert(app.includes('export async function createStudio'), 'app.js should export createStudio');
assert(!app.includes('window.studio'), 'app.js should not set a global studio');

console.log('smoke OK — vendored engine renders, no local folio/ copy, createStudio exported');
