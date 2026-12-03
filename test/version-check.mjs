// Cache-buster + packaging checks (P0-2, P1-37).
// The ?v= in example/index.html must equal VERSION in js/version.js, and
// the package entry point must resolve (main + exports) and match the
// README's install/import instructions.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { VERSION } from '../js/version.js';

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('ok -', name); };

const html = readFileSync(new URL('../example/index.html', import.meta.url), 'utf8');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

ok('every ?v= in example/index.html equals VERSION', () => {
  const vs = [...html.matchAll(/\?v=([0-9]+)/g)].map(m => m[1]);
  assert(vs.length >= 2, 'expected at least two versioned URLs (css + main.js)');
  assert(new Set(vs).size === 1, `?v= values diverge: ${vs.join(', ')}`);
  assert.equal(vs[0], VERSION, `?v=${vs[0]} does not match VERSION=${VERSION}`);
});
ok('package.json exposes a resolvable entry point (P0-2)', () => {
  assert.equal(pkg.main, './js/app.js');
  assert.equal(pkg.exports['.'], './js/app.js');
  assert(pkg.files.includes('js/'), 'files should include js/');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert(app.includes('export async function createStudio'), 'the entry point should export createStudio');
});
ok('README install/import matches the entry point', () => {
  assert(readme.includes('npm install @andojoks/folio-studio-builder'));
  assert(readme.includes("import { createStudio } from '@andojoks/folio-studio-builder'"));
});
ok('README documents the corrected event payloads (P1-21)', () => {
  assert(readme.includes('{ ids, elements }'), 'selection payload should be {ids, elements}');
  assert(readme.includes('{ page, pageCount, selection }'), 'render payload should be {page, pageCount, selection}');
  assert(readme.includes('{ error }'), 'error payload should be {error}');
});
ok('README documents the document presets and the rollback procedure', () => {
  assert(readme.includes('single-page'), 'presets should be documented');
  assert(readme.includes('Rollback'), 'rollback should be documented');
  assert(readme.includes('GitHub Pages'), 'the hosting decision should be recorded');
});
ok('the example uses no blocking dialogs (P1-27 follow-on)', () => {
  // Comments may mention prompt()/confirm() as the thing that was removed;
  // strip them (and block comments) before checking the code itself.
  const strip = (src) => src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const f of ['designerUI.js', 'libraryUI.js', 'svgUI.js', 'codeUI.js', 'specUI.js', 'main.js', 'ui.js']) {
    const src = strip(readFileSync(new URL(`../example/js/${f}`, import.meta.url), 'utf8'));
    assert(!src.includes('prompt(') && !src.includes('confirm('), `${f} still uses a blocking dialog`);
  }
});
ok('Stage zoom range matches the README (0.1–8, P1-21)', () => {
  const src = readFileSync(new URL('../js/stage.js', import.meta.url), 'utf8');
  assert(src.includes('Math.min(8, z)'), 'setZoom should clamp to 8');
  assert(readme.includes('(0.1–8)'), 'README should say 0.1–8');
});
ok('no vercel.json is left undecided (P1-38)', () => {
  assert(!existsSync(new URL('../vercel.json', import.meta.url)), 'vercel.json should be gone — Pages is the host');
  assert(readme.includes('vercel.json` was removed'), 'README should record that vercel.json was removed, not leave it undecided');
});

console.log(`version-check OK — ${passed} checks passed`);
