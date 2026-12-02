// Smoke test for @andojoks/folio-studio-builder v2 (headless core + example).
// Run: npm test (after npm install).
// Checks the vendored engine renders, that no file references the old local
// folio/ copy, that the core injects no shell UI and owns no file dialogs or
// downloads, and that the example imports only the public entry.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Folio } from '../vendor/folio-studio-js/src/index.js';

// 1. The vendored engine (the copy the studio actually loads in the browser) renders.
const doc = Folio.fromTemplate('invoice');
const pdf = doc.toPDF();
assert(pdf.length > 1000, 'vendored engine should render a PDF');
assert(Buffer.from(pdf.subarray(0, 5)).toString() === '%PDF-', 'vendored PDF should start with %PDF-');

// 2. No core or example file may reference the old local folio/ copy.
for (const dir of ['../js/', '../example/js/']) {
  for (const f of await readdir(new URL(dir, import.meta.url))) {
    const src = await readFile(new URL(`${dir}${f}`, import.meta.url), 'utf8');
    assert(!src.includes('../folio/'), `${dir}${f} still references ../folio/`);
  }
}

// 3. The core is headless: no shell HTML, no file dialogs, no globals.
const coreFiles = await readdir(new URL('../js/', import.meta.url));
let coreSrc = '';
for (const f of coreFiles) coreSrc += await readFile(new URL(`../js/${f}`, import.meta.url), 'utf8');
assert(!coreSrc.includes('topbar'), 'core must not inject a topbar');
assert(!coreSrc.includes('<header'), 'core must not inject shell HTML');
assert(!coreSrc.includes('prompt('), 'core must not prompt()');
assert(!coreSrc.includes('confirm('), 'core must not confirm()');
assert(!coreSrc.includes('pickFile'), 'core must not open file pickers');
assert(!coreSrc.includes('window.'), 'core must not set globals');
assert(!coreSrc.includes('localStorage') || coreSrc.includes('options.autosave'), 'core touches localStorage only for opt-in autosave');

// 4. createStudio is exported; the mount API is in place.
const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
assert(app.includes('export async function createStudio'), 'app.js should export createStudio');
assert(!app.includes('window.studio'), 'app.js should not set a global studio');

// 5. The example imports only the public entry — no core internals.
for (const f of await readdir(new URL('../example/js/', import.meta.url))) {
  const src = await readFile(new URL(`../example/js/${f}`, import.meta.url), 'utf8');
  for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    const spec = m[1];
    if (spec.startsWith('.') && spec.includes('/js/')) {
      assert(spec === '../../js/app.js', `${f} imports core internal ${spec} — only the public entry is allowed`);
    }
  }
}

// 6. The root URL serves the example; the example page mounts the studio.
const rootHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
assert(rootHtml.includes('example/'), 'root index.html should point at the example');
const exHtml = await readFile(new URL('../example/index.html', import.meta.url), 'utf8');
assert(exHtml.includes('"@andojoks/folio-studio-js": "../vendor/folio-studio-js/src/index.js"'), 'example import map should point at the vendored engine');
assert(exHtml.includes('./js/main.js'), 'example page should load main.js');

console.log('smoke OK — vendored engine renders, no local folio/ copy, headless core, example uses only the public entry');
