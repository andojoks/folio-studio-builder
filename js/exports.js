// Shared "Export" panel: PDF, SVG (page / all), PNG, with options.
import { h, section, btn, download, toast, row, selectInput } from './ui.js';
import { svgToPng } from './engine.js';

export function exportPanel({ getDoc, getName, getPage, extras = [] }) {
  const opt = { live: false, scale: 2 };
  const run = async (fn) => { try { await fn(); } catch (e) { console.error(e); toast('Export failed: ' + e.message, 4000); } };
  const safe = () => (getName() || 'document').replace(/[^\w.-]+/g, '-').toLowerCase();
  const svgOpts = () => ({ textMode: opt.live ? 'text' : 'path' });
  const box = h('div');
  box.append(section('Download',
    h('div', { class: 'btns' },
      btn('⬇ PDF', () => run(() => { const d = getDoc(); const t = performance.now(); const b = d.toPDF(); download(`${safe()}.pdf`, b, 'application/pdf'); toast(`PDF ready · ${(b.length / 1024).toFixed(0)} KB · ${(performance.now() - t).toFixed(0)} ms`); }), 'primary'),
      btn('⬇ SVG (this page)', () => run(() => { const d = getDoc(); download(`${safe()}-${getPage() + 1}.svg`, d.toSVG(getPage(), svgOpts()), 'image/svg+xml'); })),
      btn('⬇ SVG (all pages)', () => run(() => { const d = getDoc(); d.toSVGs(svgOpts()).forEach((s, i) => setTimeout(() => download(`${safe()}-${i + 1}.svg`, s, 'image/svg+xml'), i * 250)); })),
      btn('⬇ PNG (this page)', () => run(async () => { const d = getDoc(), p = d.pages[getPage()]; download(`${safe()}-${getPage() + 1}.png`, await svgToPng(d.toSVG(getPage(), { textMode: 'path' }), p.width, p.height, opt.scale), 'image/png'); }))),
    row('PNG scale', selectInput(2, [[1, '1× (96 dpi)'], [2, '2× (192 dpi)'], [3, '3× (288 dpi)']], (v) => { opt.scale = +v; })),
    h('label', { class: 'hint', style: { display: 'flex', gap: '8px', alignItems: 'flex-start' } },
      h('input', { type: 'checkbox', onchange: (e) => { opt.live = e.target.checked; } }),
      h('span', null, 'SVG: keep text as live, editable text (embeds the fonts, larger file). Off = text converted to outlines, identical everywhere.'))));
  if (extras.length) box.append(section('More', h('div', { class: 'btns' }, extras)));
  return box;
}
