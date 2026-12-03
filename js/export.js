// Pure export operations on a Folio document. They return data — bytes, SVG
// strings, a PNG blob — and never trigger a download or touch the DOM. The
// importer decides what to do with the result.
import { svgToPng } from './engine.js';

export function pdfBytes(doc) { return doc.toPDF(); }

export function svgBytes(doc, page = 0, { live = false, pretty = false } = {}) {
  return doc.toSVG(page, { textMode: live ? 'text' : 'path', pretty });
}

export function svgsBytes(doc, { live = false } = {}) {
  return doc.toSVGs({ textMode: live ? 'text' : 'path' });
}

export async function pngBytes(doc, page = 0, scale = 2) {
  const p = doc.pages[page];
  return svgToPng(doc.toSVG(page, { textMode: 'path' }), p.width, p.height, scale);
}

export const slugify = (name) => (name || 'document').replace(/[^\w.-]+/g, '-').toLowerCase();
