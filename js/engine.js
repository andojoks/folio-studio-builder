// Folio engine wiring: one shared font registry for the whole app (fonts are parsed once).
// The engine comes from the @andojoks/folio-studio-js package, vendored into
// vendor/folio-studio-js/ by `npm run vendor` (see scripts/vendor.mjs).
import { Folio, FontRegistry } from '@andojoks/folio-studio-js';
export { Folio };

export const registry = new FontRegistry();
export async function initFonts() {
  await Folio.loadBundledFonts(new URL('../vendor/folio-studio-js/fonts/', import.meta.url).href);
  new Folio({ fontRegistry: registry }).useDefaultFonts();
}
export const newDoc = (o = {}) => new Folio({ ...o, fontRegistry: registry });
export const fontFamilies = () => registry.families();
export const fontWeights = (family) => [...new Set(registry.faces.filter(f => f.family === family).map(f => f.weight))].sort((a, b) => a - b);
export function addCustomFont(family, bytes, opts) { return registry.add(family, bytes, opts); }

/** Rasterize an SVG string to a PNG blob via <canvas> (path-mode SVGs are self-contained). */
export async function svgToPng(svg, w, h, scale = 2) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
