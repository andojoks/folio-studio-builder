// Shared image validation + downscaling (P1-25). Used by the Designer's
// addImageFile path and by the example's asset ingest (assets.js), so the
// two paths can no longer disagree about what is allowed.
//
// Limits: PNG or JPEG only; at most MAX_IMAGE_BYTES (8 MB) as uploaded;
// at most MAX_IMAGE_DIMENSION (2048 px) on a side after ingest — larger
// images are downscaled on a canvas (JPEG re-encoded at 0.85, PNG kept
// PNG) before they are stored, so a multi-MB photo never lands in all 80
// history snapshots and in autosave.
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 2048;
const ACCEPTED_TYPES = ['image/png', 'image/jpeg'];

/** Validate an image File/Blob. Throws a user-facing Error on the first
 *  problem (wrong type, too large). Returns { type, size } when valid. */
export function validateImageFile(file) {
  if (!file) throw new Error('No image file given.');
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new Error('Only PNG and JPEG images are supported.');
  }
  if (typeof file.size === 'number' && file.size > MAX_IMAGE_BYTES) {
    throw new Error(`That image is ${(file.size / 1048576).toFixed(1)} MB — the limit is ${MAX_IMAGE_BYTES / 1048576} MB.`);
  }
  return { type: file.type, size: file.size };
}

/** Validate an image Blob fetched from a URL (same rules as a file). */
export function validateImageBlob(blob) {
  return validateImageFile(blob);
}

function downscaleCanvas(img, w, h) {
  const s = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(w, h));
  if (s >= 1) return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/**
 * Downscale a data: URI image when either side exceeds MAX_IMAGE_DIMENSION.
 * Returns { src, w, h } — the original when already small enough. Rejects
 * when the image cannot be decoded.
 */
export async function downscaleDataUrl(src, w, h) {
  if (Math.max(w || 0, h || 0) <= MAX_IMAGE_DIMENSION) return { src, w, h };
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Could not decode the image.')); img.src = src; });
  const c = downscaleCanvas(img, img.naturalWidth || w, img.naturalHeight || h);
  if (!c) return { src, w, h };
  const type = /^data:image\/png/.test(src) ? 'image/png' : 'image/jpeg';
  return { src: c.toDataURL(type, 0.85), w: c.width, h: c.height };
}
