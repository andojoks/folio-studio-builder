// Pure export operations on a Folio document. They return data — bytes, SVG
// strings, a PNG blob — and never trigger a download or touch the DOM. The
// importer decides what to do with the result.
import { svgToPng } from './engine.js';

export function pdfBytes(doc) {
  if (!doc) throw new Error('No document to export — the last run failed. Fix the error shown in the banner first.');
  return doc.toPDF();
}

export function svgBytes(doc, page = 0, { live = false, pretty = false } = {}) {
  if (!doc) throw new Error('No document to export — the last run failed. Fix the error shown in the banner first.');
  return doc.toSVG(page, { textMode: live ? 'text' : 'path', pretty });
}

export function svgsBytes(doc, { live = false } = {}) {
  if (!doc) throw new Error('No document to export — the last run failed. Fix the error shown in the banner first.');
  return doc.toSVGs({ textMode: live ? 'text' : 'path' });
}

export async function pngBytes(doc, page = 0, scale = 2) {
  if (!doc) throw new Error('No document to export — the last run failed. Fix the error shown in the banner first.');
  const p = doc.pages[page];
  if (!p) throw new Error(`No page ${page + 1} to export.`);
  return svgToPng(doc.toSVG(page, { textMode: 'path' }), p.width, p.height, scale);
}

export const slugify = (name) => (name || 'document').replace(/[^\w.-]+/g, '-').toLowerCase();
