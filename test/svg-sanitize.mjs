// SVG sanitiser + the P1-19 proof of concept.
//
// PoC: Folio.fromSVG() preserves a user-supplied <script>, <style>,
// <foreignObject> and on*/javascript: attributes verbatim into the
// exported SVG (the engine's dom.js serialize() has an explicit raw
// passthrough for <style>/<script> children). That means any SVG string
// reaching innerHTML would execute script in the studio origin — hence
// sanitizeSvg() (js/sanitize.js), applied by the Stage before innerHTML,
// by SvgMode before parsing, and by the Library/Pages thumbnails.
import assert from 'node:assert/strict';
import { Folio } from '../vendor/folio-studio-js/src/index.js';
import { registry } from '../js/engine.js';
import { sanitizeSvg, svgNeedsSanitizing } from '../js/sanitize.js';
import { SvgMode } from '../js/svgmode.js';

new Folio({ fontRegistry: registry }).useDefaultFonts();

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('ok -', name); };

const EVIL = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">'
  + '<script>alert(1)</script><style>.x{fill:red}</style>'
  + '<foreignObject x="0" y="0" width="100" height="100"><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>'
  + '<rect x="10" y="10" width="50" height="50" fill="red" onclick="alert(2)" onmouseover="alert(3)"/>'
  + '<a href="javascript:alert(4)"><text x="10" y="100">click</text></a>'
  + '<iframe src="https://example.com"></iframe></svg>';

ok('PoC: the engine preserves script/style/foreignObject/on*/javascript: in exported SVG', () => {
  const doc = Folio.fromSVG(EVIL, {}, { defaultFonts: true });
  const out = doc.toSVG(0, { textMode: 'text' });
  assert(out.includes('<script>alert(1)</script>'), 'engine should preserve <script> (the vulnerability)');
  assert(out.includes('<style>'), 'engine should preserve <style>');
  assert(out.includes('<foreignObject'), 'engine should preserve <foreignObject>');
  assert(out.includes('onclick='), 'engine should preserve onclick');
  assert(out.includes('javascript:alert(4)'), 'engine should preserve javascript: href');
});

ok('sanitizeSvg strips every dangerous construct', () => {
  const clean = sanitizeSvg(EVIL);
  assert(!/<script/i.test(clean), 'script must go');
  assert(!/<style/i.test(clean), 'style must go');
  assert(!/<foreignObject/i.test(clean), 'foreignObject must go');
  assert(!/<iframe/i.test(clean), 'iframe must go');
  assert(!/\son\w+\s*=/.test(clean), 'on* attributes must go');
  assert(!/javascript:/i.test(clean), 'javascript: hrefs must go');
});
ok('sanitizeSvg keeps safe shapes, text, gradients and image hrefs', () => {
  const safe = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect x="1" y="2" width="10" height="10" fill="url(#g)"/><text x="5" y="5">Hi</text><image href="data:image/png;base64,AAA=" x="0" y="0" width="10" height="10"/></svg>';
  assert.equal(sanitizeSvg(safe), safe);
  assert.equal(svgNeedsSanitizing(safe), false);
  assert.equal(svgNeedsSanitizing(EVIL), true);
});
ok('sanitizeSvg handles mixed case, unquoted attrs and data:text/html hrefs', () => {
  const mixed = '<svg><ScRiPt>alert(1)</ScRiPt><rect onClick=alert(1) /><a href="JaVaScRiPt:alert(1)">x</a><a href="data:text/html,<script>alert(1)</script>">y</a></svg>';
  const clean = sanitizeSvg(mixed);
  assert(!/script/i.test(clean) && !/onclick/i.test(clean) && !/javascript:/i.test(clean) && !/data:text\/html/i.test(clean));
});
ok('SvgMode sanitises a pasted SVG before parsing, so its output is clean', () => {
  const shown = [], errors = [];
  const stage = { page: 0, show(doc) { shown.push(doc); }, error(e) { errors.push(e); }, fit() {} };
  const events = { emit() {} };
  const svg = new SvgMode({ stage, events });
  svg.load(EVIL, {}, 'evil');
  assert.equal(errors.length, 0, 'sanitised SVG should render without error');
  const out = shown[0].toSVG(0, { textMode: 'text' });
  assert(!/<script/i.test(out) && !/foreignObject/i.test(out) && !/onclick/i.test(out) && !/javascript:/i.test(out), 'rendered output must be clean');
});

console.log(`svg-sanitize OK — ${passed} checks passed`);
