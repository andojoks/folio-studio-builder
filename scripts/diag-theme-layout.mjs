// Diagnostic probe: (1) certificate Designer layout vs the other templates,
// (2) the theme the Library passes for each template vs the theme the other
// tabs use. Pure Node; the Library/Designer stage and events are stubs.
// Run: node /tmp/folio-diag.mjs (from the builder dir).
import { Folio, registry } from './js/engine.js';
import { Library } from './js/library.js';
import { convertTemplate } from './js/template-import.js';
import { theme as resolveTheme } from './vendor/folio-studio-js/templates/_kit.js';

await Folio.loadBundledFonts(new URL('./vendor/folio-studio-js/', import.meta.url).href).catch(() => {});

const stage = { page: 0, show() {}, error(e) { console.error('stage error:', e.message); }, fit() {} };
const events = { emit() {} };
const lib = new Library({ stage, events, options: {} });

const order = Folio.templates.map(t => t.name);
console.log('library order:', order.join(', '));

// Simulate the user flow: start on the certificate, then select each template
// below it in order, recording what the Library passes at each step.
for (const name of order) {
  lib.selectTemplate(name);
  const ctx = lib.getTemplateContext();
  const t = Folio.template(name);
  const fallback = { certificate: 'navy', letter: 'classic', 'report-card': 'royal', transcript: 'ink', invoice: 'teal', 'id-card': 'azure' }[name];
  const resolved = resolveTheme(t.themes, ctx.theme, fallback);
  const doc = Folio.fromTemplate(name, ctx.data, { fontRegistry: registry, ...(ctx.theme ? { theme: ctx.theme } : {}) });
  const page = doc.pages[0];
  const { project } = convertTemplate(name, ctx.data, ctx.theme);
  console.log(`\n== ${name} ==`);
  console.log(`  library themeName=${lib.getThemeName()}  ctx.theme keys=${ctx.theme ? Object.keys(ctx.theme).join(',') : '(none)'}`);
  console.log(`  resolved theme (what the render uses): accent=${resolved.accent || resolved.a} paper=${resolved.paper || '(n/a)'} tint=${resolved.tint || '(n/a)'}`);
  console.log(`  engine page: ${page.width} x ${page.height}  |  designer project: ${project.width} x ${project.height}  |  pages=${project.pages.length} elements=${project.pages.reduce((n, p) => n + p.elements.length, 0)}`);
  console.log(`  first-page element bbox x range: min=${Math.min(...project.pages[0].elements.map(e => e.x))} max=${Math.max(...project.pages[0].elements.map(e => e.x + (e.w || 0)))} ; y range: min=${Math.min(...project.pages[0].elements.map(e => e.y))} max=${Math.max(...project.pages[0].elements.map(e => e.y + (e.h || 0)))}`);
}
