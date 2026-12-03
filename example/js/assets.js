// Asset gallery helpers for the example UI (browser-only).
// An asset is { id, name, kind, src, url, w, h } where `src` is the embedded
// data: URI and `url` is the original external URL ('' when uploaded).
// Images are embedded at ingest time: the SVG renderer passes an external
// URL through, but the PDF path needs the actual bytes (the engine's
// loadImageBytes throws for remote URLs), so a URL is fetched and stored as
// a data: URI the moment it enters the gallery.
//
// Limits (shared with the Designer's addImageFile, js/image-validation.js):
// PNG/JPEG only, ≤8 MB, downscaled to 2048 px on a side at ingest.
import { validateImageFile, validateImageBlob, downscaleDataUrl } from '../../js/app.js';
const uid = () => 'a' + Math.random().toString(36).slice(2, 10);

export function isImageDataUrl(s) {
  return typeof s === 'string' && /^data:image\/(png|jpeg);base64,/.test(s);
}
export function makeAsset({ name, kind, src, url, w, h }) {
  return { id: uid(), name: name || 'asset', kind: kind || 'other', src, url: url || '', w: w || 0, h: h || 0 };
}
/** The kind an image field suggests, from its label (logo / photo / signature). */
export function kindFromLabel(label) {
  if (/logo/i.test(label)) return 'logo';
  if (/photo/i.test(label)) return 'photo';
  if (/signature/i.test(label)) return 'signature';
  return 'other';
}
/** A display name for an image URL: the last path segment without its extension. */
export function nameFromUrl(url) {
  try {
    const u = new URL(url);
    const seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    const name = seg.replace(/\.[^.]+$/, '');
    return name || u.hostname || 'image';
  } catch { return 'image'; }
}

const readAsDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(new Error('Could not read the image file.'));
  r.readAsDataURL(blob);
});
const dimensions = (src) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
  img.onerror = () => rej(new Error('Could not decode the image.'));
  img.src = src;
});

/** Ingest an uploaded file. Returns { src, w, h } with src a data: URI. */
export async function ingestFile(file) {
  validateImageFile(file);
  const src = await readAsDataUrl(file);
  const { w, h } = await dimensions(src);
  return downscaleDataUrl(src, w, h);
}

/** Ingest an external image URL (fetched and embedded as a data: URI).
 *  Returns { src, w, h }. Throws a user-facing Error on failure. */
export async function ingestUrl(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) throw new Error('Enter a full http(s) image URL.');
  let res;
  try {
    res = await fetch(u, { mode: 'cors' });
  } catch {
    throw new Error('Could not fetch that URL — the site may not allow cross-origin access. Try downloading the image and uploading it instead.');
  }
  if (!res.ok) throw new Error(`That URL returned ${res.status}. Try downloading the image and uploading it instead.`);
  const blob = await res.blob();
  validateImageBlob(blob);
  const src = await readAsDataUrl(blob);
  const { w, h } = await dimensions(src);
  return downscaleDataUrl(src, w, h);
}

/**
 * The dataForm options that wire an image field to the asset gallery.
 * `studio` is the example's studio object (studio.designer owns the
 * project the gallery lives in). Returns { assets, addAssetUrl }:
 *  - assets() — the gallery's current assets (a function, so the picker
 *    always sees the latest list).
 *  - addAssetUrl(url, label) — ingests a URL into the gallery (the kind is
 *    inferred from the field label) and returns the new asset.
 */
export function assetFormOpts(studio) {
  return {
    assets: () => studio.designer.getAssets(),
    addAssetUrl: async (url, label) => {
      const { src, w, h } = await ingestUrl(url);
      const asset = makeAsset({ name: nameFromUrl(url), kind: kindFromLabel(label || ''), src, url, w, h });
      studio.designer.addAsset(asset);
      return asset;
    }
  };
}
