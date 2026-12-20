/**
 * Prepare a farmer's photo for the diagnosis / fertilizer-OCR endpoints.
 *
 * Fix (2026-12-13): phone photos are usually 3–8 MB, but the API caps
 * images at 2 MB, so most real photos were rejected before analysis
 * ("ছবি বিশ্লেষণ করা হয়নি"). Downscale in the browser to a max
 * dimension of 1280px and re-encode as JPEG — plenty for leaf symptoms
 * and sack labels, and comfortably under the cap. If decoding fails
 * (e.g. HEIC in a browser without support), fall back to the raw file
 * when it is already small enough, else report too-large honestly.
 */

import { MAX_PHOTO_BYTES } from '@agromind/shared';

export { MAX_PHOTO_BYTES };
const MAX_DIMENSION = 1280;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read_failed'));
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new Error('decode_failed')), 3_000);
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error('decode_failed'));
    };
    image.src = src;
  });
}

const SERVER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Returns a data URL (jpeg, ≤2 MB decoded) or throws
 * Error('too_large') when the photo cannot be shrunk enough.
 */
export async function photoToDataUrl(file: File): Promise<string> {
  const original = await readAsDataUrl(file);
  // Already acceptable to the API: send as-is (no re-encode quality loss).
  if (file.size <= MAX_PHOTO_BYTES && SERVER_IMAGE_TYPES.includes(file.type)) return original;
  try {
    const image = await loadImage(original);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
    if (scale === 1 && file.size <= MAX_PHOTO_BYTES) return original;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('decode_failed');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.85, 0.7, 0.55]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      // base64 length * 3/4 ≈ decoded bytes
      if ((dataUrl.length * 3) / 4 <= MAX_PHOTO_BYTES) return dataUrl;
    }
    throw new Error('too_large');
  } catch (error) {
    if (error instanceof Error && error.message === 'too_large') throw error;
    // Decode failed (e.g. HEIC): only fall back to the raw file when the
    // API actually accepts its type — otherwise it would be rejected
    // server-side with a confusing error after a long upload.
    if (file.size <= MAX_PHOTO_BYTES && SERVER_IMAGE_TYPES.includes(file.type)) return original;
    throw new Error(SERVER_IMAGE_TYPES.includes(file.type) ? 'too_large' : 'unsupported_type');
  }
}
