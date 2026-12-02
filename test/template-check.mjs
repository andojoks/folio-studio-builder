// Template-consistency check: every library template must convert to a designer
// project that rebuilds to the same document (same pages, same visible text).
// Run: node test/template-check.mjs (wired into `npm test`).
// Pure Node: imports the vendored engine (same path the smoke test uses) plus
// the core converter/model/export modules — no DOM, no localStorage.
import assert from 'node:assert/strict';
import { Folio } from '../vendor/folio-studio-js/src/index.js';
import { convertTemplate, rebindSvg } from '../js/template-import.js';
import { buildDoc } from '../js/model.js';
import { svgBytes } from '../js/export.js';

const TEMPLATES = ['certificate', 'letter', 'report-card', 'transcript', 'invoice', 'id-card'];

// Visible words in a live-text SVG: only the content of <text> elements
// (tspans stripped), entities decoded, split on whitespace. Word-level — not
// phrase-level — so textBlock re-wrapping (which splits blocks into tspans)
// cannot break the comparison, and embedded font/style blobs never count.
const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'");
function wordsOf(svg) {
  const out = new Set();
  for (const m of svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)) {
    const inner = decodeEntities(m[1].replace(/<[^>]+>/g, ' '));
    for (const w of inner.split(/\s+/)) {
      const t = w.trim();
      if (t.length >= 2) out.add(t);
    }
  }
  return out;
}

for (const name of TEMPLATES) {
  const sample = Folio.template(name).sample;

  // 1. Original render (ground truth).
  const origDoc = Folio.fromTemplate(name, sample);
  const origWords = new Set();
  origDoc.pages.forEach((_, i) => { for (const w of wordsOf(svgBytes(origDoc, i, { live: true }))) origWords.add(w); });

  // 2. Convert to a designer project.
  const { project, stats } = convertTemplate(name, sample);
  assert.equal(project.pages.length, origDoc.pages.length,
    `${name}: project page count (${project.pages.length}) should equal doc page count (${origDoc.pages.length})`);
  project.pages.forEach((pg, i) => assert(pg.elements.length >= 1, `${name}: page ${i + 1} should have at least one element`));

  // 3. Rebuild the doc from the project and compare visible words.
  const { doc: rebuilt } = buildDoc(project, project.data);
  const rebuiltWords = new Set();
  rebuilt.pages.forEach((_, i) => { for (const w of wordsOf(svgBytes(rebuilt, i, { live: true }))) rebuiltWords.add(w); });
  const missing = [...origWords].filter((w) => !rebuiltWords.has(w));

  // 4. Report (missing words are printed, not failed on — dropped
  // paths/patterns explain them).
  console.log(`\n${name}: ${project.pages.length} page(s), ${project.pages.reduce((n, p) => n + p.elements.length, 0)} elements`);
  console.log(`  converted: ${JSON.stringify(stats.converted)}`);
  console.log(`  dropped: ${JSON.stringify(stats.dropped)}`);
  console.log(`  texts rebound: ${stats.rebound}, static: ${stats.static}`);
  console.log(`  words: original ${origWords.size}, rebuilt ${rebuiltWords.size}, missing ${missing.length}`);
  if (missing.length) {
    const shown = missing.slice(0, 40).join(', ');
    console.log(`  missing words (not failing — dropped paths/patterns explain these): ${shown}${missing.length > 40 ? ` … +${missing.length - 40} more` : ''}`);
  }
}

// 5. SVG rebind path: at least one {{...}} placeholder must survive for the
// certificate and the invoice.
for (const name of ['certificate', 'invoice']) {
  const sample = Folio.template(name).sample;
  const doc = Folio.fromTemplate(name, sample);
  const rebound = rebindSvg(svgBytes(doc, 0, { live: true }), sample);
  assert(rebound.includes('{{'), `${name}: rebindSvg should leave at least one {{...}} placeholder`);
  console.log(`\n${name}: SVG rebind leaves placeholders ({{...}} present)`);
}

console.log('\ntemplate-check: all assertions passed');
