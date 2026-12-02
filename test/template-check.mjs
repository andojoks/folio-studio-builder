// Template-consistency check: every library template must convert to a designer
// project that rebuilds to the same document (same pages, same visible text),
// and must round-trip through the SVG mode (rebind -> fromSVG) with no text lost.
// Run: node test/template-check.mjs (wired into `npm test`).
// Pure Node: imports the vendored engine (same path the smoke test uses) plus
// the core converter/model/export modules — no DOM, no localStorage.
import assert from 'node:assert/strict';
import { Folio, parseXML } from '../vendor/folio-studio-js/src/index.js';
import { convertTemplate, rebindSvg } from '../js/template-import.js';
import { buildDoc } from '../js/model.js';
import { svgBytes } from '../js/export.js';
import { registry } from '../js/engine.js';

const TEMPLATES = ['certificate', 'letter', 'report-card', 'transcript', 'invoice', 'id-card'];

// Exact phrases in a live-text SVG: the concatenated text of each <text>
// element, trimmed, internal whitespace collapsed. Exact — not word-level —
// so a single-line text that wraps onto two lines ("D. Mbeki" -> "D." /
// "Mbeki", whose concatenation is "D.Mbeki") fails the comparison instead of
// being hidden by word-splitting.
function phrasesOf(svg) {
  const root = parseXML(svg);
  const out = [];
  const walk = (el) => {
    if (typeof el === 'string') return;
    if (el.tag === 'text') {
      const t = (el.text || '').replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    }
    for (const c of el.children || []) walk(c);
  };
  walk(root);
  return out.sort();
}
const diff = (a, b) => {
  const bc = new Map();
  for (const x of b) bc.set(x, (bc.get(x) || 0) + 1);
  return a.filter((x) => { const n = bc.get(x) || 0; if (n > 0) { bc.set(x, n - 1); return false; } return true; });
};
// Position of each text: the first <tspan>'s (x, y) — the live-text export
// stores positions only on tspans, never on the parent <text>. Sorted triples
// so two identical phrases at different places still compare correctly.
function positionsOf(svg) {
  const root = parseXML(svg);
  const out = [];
  const walk = (el) => {
    if (typeof el === 'string') return;
    if (el.tag === 'text') {
      const t = (el.text || '').replace(/\s+/g, ' ').trim();
      if (t) {
        const first = (el.children || []).find(c => typeof c !== 'string' && c.tag === 'tspan');
        const x = first?.attrs.x ?? el.attrs.x, y = first?.attrs.y ?? el.attrs.y;
        out.push({ t, x: x === undefined ? NaN : +x, y: y === undefined ? NaN : +y });
      }
    }
    for (const c of el.children || []) walk(c);
  };
  walk(root);
  return out.sort((a, b) => a.t.localeCompare(b.t) || a.x - b.x || a.y - b.y);
}
function assertPositions(name, where, orig, got, tol = 2) {
  assert.equal(got.length, orig.length, `${name} ${where}: text count (${got.length}) should equal original (${orig.length})`);
  for (let i = 0; i < orig.length; i++) {
    assert.equal(got[i].t, orig[i].t, `${name} ${where}: text ${i} should be ${JSON.stringify(orig[i].t)}`);
    assert.ok(Math.abs(got[i].x - orig[i].x) <= tol && Math.abs(got[i].y - orig[i].y) <= tol,
      `${name} ${where}: ${JSON.stringify(orig[i].t)} moved from (${orig[i].x}, ${orig[i].y}) to (${got[i].x}, ${got[i].y})`);
  }
}

for (const name of TEMPLATES) {
  const sample = Folio.template(name).sample;

  // 1. Original render (ground truth).
  const origDoc = Folio.fromTemplate(name, sample);
  const origPhrases = origDoc.pages.map((_, i) => phrasesOf(svgBytes(origDoc, i, { live: true })));

  // 2. Convert to a designer project.
  const { project, stats } = convertTemplate(name, sample);
  assert.equal(project.pages.length, origDoc.pages.length,
    `${name}: project page count (${project.pages.length}) should equal doc page count (${origDoc.pages.length})`);
  project.pages.forEach((pg, i) => assert(pg.elements.length >= 1, `${name}: page ${i + 1} should have at least one element`));

  // 3. Rebuild the doc from the project and compare EXACT phrases per page.
  // (A wrap changes the phrase — "D. Mbeki" becomes "D.Mbeki" — so this
  // catches single-line texts that wrapped; the old word-level comparison
  // re-inserted spaces at tag boundaries and hid it.)
  // Positions are compared too: the old size*0.8 baseline->top constant put
  // every text too low, and the check never looked at positions before.
  const { doc: rebuilt } = buildDoc(project, project.data);
  const origPos = origDoc.pages.map((_, i) => positionsOf(svgBytes(origDoc, i, { live: true })));
  rebuilt.pages.forEach((_, i) => {
    const rp = phrasesOf(svgBytes(rebuilt, i, { live: true }));
    const missing = diff(origPhrases[i], rp);
    const extra = diff(rp, origPhrases[i]);
    assert.deepEqual(missing, [], `${name} page ${i + 1}: phrases lost in the designer rebuild: ${JSON.stringify(missing)}`);
    assert.deepEqual(extra, [], `${name} page ${i + 1}: phrases gained in the designer rebuild: ${JSON.stringify(extra)}`);
    assertPositions(name, `designer rebuild page ${i + 1}`, origPos[i], positionsOf(svgBytes(rebuilt, i, { live: true })));
  });

  // 4. SVG round-trip (what the SVG tab does): rebind the live SVG to
  // {{...}} placeholders, feed it through fromSVG with the same data, and
  // compare exact phrases on page 0. A placeholder the engine cannot resolve
  // (e.g. an array-index path like {{signatories[0].name}}) renders empty,
  // so its phrase goes missing here. Positions are compared too: rebindSvg
  // used to drop the tspan coordinates, piling every rebound text at (0,0).
  const rebound = rebindSvg(svgBytes(origDoc, 0, { live: true }), sample);
  const roundTripped = Folio.fromSVG(rebound, sample, { fontRegistry: registry });
  const rtPhrases = phrasesOf(svgBytes(roundTripped, 0, { live: true }));
  const rtMissing = diff(origPhrases[0], rtPhrases);
  const rtExtra = diff(rtPhrases, origPhrases[0]);
  assert.deepEqual(rtMissing, [], `${name}: phrases lost in the SVG round-trip (unresolved {{...}}?): ${JSON.stringify(rtMissing)}`);
  assert.deepEqual(rtExtra, [], `${name}: phrases gained in the SVG round-trip: ${JSON.stringify(rtExtra)}`);
  assertPositions(name, 'SVG round-trip page 0', origPos[0], positionsOf(svgBytes(roundTripped, 0, { live: true })));

  console.log(`\n${name}: ${project.pages.length} page(s), ${project.pages.reduce((n, p) => n + p.elements.length, 0)} elements`);
  console.log(`  converted: ${JSON.stringify(stats.converted)}`);
  console.log(`  dropped: ${JSON.stringify(stats.dropped)}`);
  console.log(`  texts rebound: ${stats.rebound}, static: ${stats.static}`);
  console.log(`  phrases: page 0 original ${origPhrases[0].length}, rebuilt + SVG round-trip match`);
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

// 6. Certificate Designer fidelity (the Designer must display like the
// Library): the corner arcs, the mesh background and the vignette.
// - Arcs: the converter stores path `d` relative to the bbox origin; the
//   Designer's group translates by (x, y). An absolute `d` double-translates
//   and pushes every corner but the top-left off the page.
// - Mesh: the pattern fill must survive as a pattern paint (tile 14x14),
//   not be dropped.
// - Vignette: the radial gradient keeps its r (75%), not the 50% default,
//   or the pale gold covers far more of the page.
{
  const { project } = convertTemplate('certificate', Folio.template('certificate').sample);
  const { doc: rebuilt } = buildDoc(project, project.data);
  const svg = svgBytes(rebuilt, 0, { live: true });
  const W = project.width, H = project.height;
  // Arcs: 12 (3 per corner), all rendered on-page at the corners.
  const arcs = [...svg.matchAll(/<g transform="translate\(([0-9.]+) ([0-9.]+)\)[^>]*>\s*<path[^>]*d="M([0-9.]+) ([0-9.]+) A([0-9.]+) ([0-9.]+)/g)];
  assert.equal(arcs.length, 12, `certificate: designer rebuild should render 12 corner arcs, got ${arcs.length}`);
  for (const m of arcs) {
    const x = +m[1] + +m[3], y = +m[2] + +m[4];
    assert(x >= 0 && x <= W && y >= 0 && y <= H, `certificate: corner arc rendered at (${x}, ${y}) is off the ${W}x${H} page`);
  }
  const corners = arcs.map(m => [+m[1] + +m[3], +m[2] + +m[4]]);
  assert(corners.some(([x, y]) => x < 200 && y < 200), 'certificate: no arc at the top-left corner');
  assert(corners.some(([x, y]) => x > W - 200 && y < 200), 'certificate: no arc at the top-right corner');
  assert(corners.some(([x, y]) => x < 200 && y > H - 200), 'certificate: no arc at the bottom-left corner');
  assert(corners.some(([x, y]) => x > W - 200 && y > H - 200), 'certificate: no arc at the bottom-right corner');
  // Mesh: first element is the pattern-filled rect, and the rebuilt SVG has a pattern def.
  const mesh = project.pages[0].elements[0];
  assert.equal(mesh.fill?.type, 'pattern', `certificate: mesh rect should keep a pattern fill, got ${mesh.fill?.type || 'none'}`);
  assert.equal(mesh.fill.w, 14, 'certificate: mesh tile should be 14 wide');
  assert.equal(mesh.fill.h, 14, 'certificate: mesh tile should be 14 high');
  assert(svg.includes('<pattern'), 'certificate: designer rebuild should contain a <pattern> definition');
  assert(svg.includes('M0 7 L7 0 L14 7 L7 14 Z'), 'certificate: mesh diamond tile path should survive in the rebuild');
  // Vignette: radial gradient keeps r 75%.
  const vig = project.pages[0].elements.find(e => e.fill?.type === 'radial');
  assert(vig, 'certificate: a radial-gradient (vignette) element should exist');
  assert.equal(vig.fill.r, '75%', `certificate: vignette radial gradient should keep r 75%, got ${vig.fill.r}`);
  const rg = svg.match(/<radialGradient[^>]*r="([^"]+)"/);
  assert(rg && rg[1] === '75%', `certificate: rebuilt vignette radial gradient should have r="75%", got ${rg ? rg[1] : 'none'}`);
  console.log('\ncertificate: 12 corner arcs on-page at all four corners, mesh pattern present, vignette r 75%');
}

// 7. Image rebind: a template image bound to data keeps the {{...}} binding
// after conversion (not the baked data URI), so editing the data field
// (logo, photo, signature…) updates the designer image.
{
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const sample = Folio.template('id-card').sample;
  const { project } = convertTemplate('id-card', { ...sample, photo: png1x1 });
  const imgs = project.pages.flatMap(pg => pg.elements.filter(e => e.type === 'image'));
  assert(imgs.length >= 1, `id-card: conversion should produce at least one image element, got ${imgs.length}`);
  const photoImg = imgs.find(e => e.src === '{{photo}}');
  assert(photoImg, `id-card: the photo image should keep the {{photo}} binding, got ${JSON.stringify(imgs.map(e => String(e.src).slice(0, 40)))}`);
  // And the binding actually resolves: rebuilding with a different photo
  // still renders (the image element is live, not a frozen data URI).
  const { doc: rebuilt } = buildDoc(project, { ...project.data, photo: png1x1 });
  assert(svgBytes(rebuilt, 0, { live: true }).includes('<image'), 'id-card: rebuilt doc should still render the photo image');
  console.log('\nid-card: photo image keeps the {{photo}} binding after conversion');
}

console.log('\ntemplate-check: all assertions passed');
