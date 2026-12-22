export interface ValidatedImageResult {
  ok: true;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  dataUrl: string;
}

export interface InvalidImageResult {
  ok: false;
  error: string;
}

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_BYTES = 10 * 1024 * 1024;
const MIN_DIMENSION = 64;

function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

/**
 * Inspects real binary file header bytes (magic numbers) so renamed PDFs,
 * GIFs, SVGs, ZIPs, videos, or text files cannot spoof a PNG/JPG/WebP screenshot.
 */
function detectMagicMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'image/webp';
  }

  return null;
}

function readDataUrl(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(95, Math.round((evt.loaded / evt.total) * 100)));
      }
    };
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function probeDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
    };
    img.onerror = () => reject(new Error('Image file appears corrupted or unreadable.'));
    img.src = dataUrl;
  });
}

/**
 * Strictly validates an uploaded screenshot before ANY scanning begins:
 * - extension allowlist (.png, .jpg, .jpeg, .webp)
 * - MIME allowlist
 * - non-empty and <= 10MB
 * - real binary magic bytes (rejects renamed/spoofed files)
 * - decodable image dimensions >= 64x64px
 */
export async function validateUploadedImage(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<ValidatedImageResult | InvalidImageResult> {
  if (!file) {
    return { ok: false, error: 'No file selected.' };
  }

  if (file.size === 0) {
    return { ok: false, error: 'The selected file is empty (0 bytes). Upload a valid PNG, JPG, JPEG, or WebP screenshot.' };
  }

  if (file.size > MAX_BYTES) {
    return { ok: false, error: 'File exceeds the 10MB limit. Choose a smaller PNG, JPG, JPEG, or WebP screenshot.' };
  }

  const ext = getExtension(file.name);
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Invalid file type (${ext || 'unknown'}). Only PNG, JPG, JPEG, and WebP screenshots are accepted for scanning.`,
    };
  }

  if (file.type && !ALLOWED_MIMES.has(file.type.toLowerCase())) {
    return {
      ok: false,
      error: `Unsupported file format (${file.type}). Upload only PNG, JPG, JPEG, or WebP screenshots.`,
    };
  }

  let headerBytes: Uint8Array;
  try {
    const slice = await file.slice(0, 16).arrayBuffer();
    headerBytes = new Uint8Array(slice);
  } catch {
    return { ok: false, error: 'Could not verify the selected file header.' };
  }

  const magicMime = detectMagicMime(headerBytes);
  if (!magicMime) {
    return {
      ok: false,
      error: 'This file is not a genuine PNG, JPG, or WebP image (it may be corrupted or renamed). Scan cancelled.',
    };
  }

  let dataUrl: string;
  try {
    dataUrl = await readDataUrl(file, onProgress);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to read the selected image.',
    };
  }

  let dims: { width: number; height: number };
  try {
    dims = await probeDimensions(dataUrl);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Image appears corrupted and cannot be scanned.',
    };
  }

  if (dims.width < MIN_DIMENSION || dims.height < MIN_DIMENSION) {
    return {
      ok: false,
      error: `Image is too small (${dims.width}x${dims.height}px). Upload a clear screenshot at least ${MIN_DIMENSION}x${MIN_DIMENSION}px.`,
    };
  }

  onProgress?.(100);
  return {
    ok: true,
    mime: magicMime,
    width: dims.width,
    height: dims.height,
    dataUrl,
  };
}

/**
 * Checks whether OCR-extracted text contains enough real readable content
 * to be a message, email, notice, or payment screenshot (rejecting blank
 * images, selfies, landscapes, or random noise).
 */
export function looksLikeMessageText(ocrText: string): boolean {
  const cleaned = ocrText.trim();
  if (!cleaned) return false;
  const alnumChars = (cleaned.match(/[A-Za-z0-9\u0900-\u097F]/g) || []).length;
  const words = cleaned.split(/\s+/).filter((w) => /[A-Za-z0-9\u0900-\u097F]{2,}/.test(w));
  return alnumChars >= 8 && words.length >= 2;
}
