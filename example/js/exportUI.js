// Shared "Export" panel for the example: PDF, SVG (page / all), PNG, with options.
// The panel only calls the exporter's methods — which return data — and
// downloads the result. `exporter` is any mode controller:
// { toPDF(), toSVG(page, {live}), toSVGs({live}), toPNG(page, scale), getName(), getPage(), slug }.
import { h, section, download, toast, row, selectInput, ic } from './ui.js';

export function exportPanel({ exporter, extras = [] }) {
  const opt = { live: false, scale: 2 };
  const run = async (fn) => { try { await fn(); } catch (e) { console.error(e); toast('Export failed: ' + e.message, 4000); } };
  const safe = () => (exporter.getName() || 'document').replace(/[^\w.-]+/g, '-').toLowerCase();
  const svgOpts = () => ({ live: opt.live });
  const box = h('div');
  box.append(section('Download',
    h('div', { class: 'btns' },
      h('button', { class: 'btn primary', onclick: () => run(() => { const t = performance.now(); const b = exporter.toPDF(); download(`${safe()}.pdf`, b, 'application/pdf'); toast(`PDF ready · ${(b.length / 1024).toFixed(0)} KB · ${(performance.now() - t).toFixed(0)} ms`); }) }, ic('download'), 'PDF'),
      h('button', { class: 'btn', onclick: () => run(() => { download(`${safe()}-${exporter.getPage() + 1}.svg`, exporter.toSVG(exporter.getPage(), svgOpts()), 'image/svg+xml'); }) }, ic('download'), 'SVG (this page)'),
      h('button', { class: 'btn', onclick: () => run(() => { exporter.toSVGs(svgOpts()).forEach((s, i) => setTimeout(() => download(`${safe()}-${i + 1}.svg`, s, 'image/svg+xml'), i * 250)); }) }, ic('download'), 'SVG (all pages)'),
      h('button', { class: 'btn', onclick: () => run(async () => { download(`${safe()}-${exporter.getPage() + 1}.png`, await exporter.toPNG(exporter.getPage(), opt.scale), 'image/png'); }) }, ic('download'), 'PNG (this page)')),
    row('PNG scale', selectInput(2, [[1, '1× (96 dpi)'], [2, '2× (192 dpi)'], [3, '3× (288 dpi)']], (v) => { opt.scale = +v; })),
    h('label', { class: 'hint', style: { display: 'flex', gap: '8px', alignItems: 'flex-start' } },
      h('input', { type: 'checkbox', onchange: (e) => { opt.live = e.target.checked; } }),
      h('span', null, 'SVG: keep text as live, editable text (embeds the fonts, larger file). Off = text converted to outlines, identical everywhere.'))));
  if (extras.length) box.append(section('More', h('div', { class: 'btns' }, extras)));
  return box;
}
