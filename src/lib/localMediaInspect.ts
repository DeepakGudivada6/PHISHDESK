import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { createWorker } from 'tesseract.js';

/**
 * Decodes a QR code directly inside the browser from an HTMLCanvasElement or ImageBitmap/File.
 * Runs 100% locally with zero API calls.
 */
export function decodeQrFromCanvas(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(imgData.data, imgData.width, imgData.height);
  return code ? code.data : null;
}

export async function decodeQrFromFile(
  file: File,
  onProgress?: (pct: number, stage: string) => void,
): Promise<string | null> {
  onProgress?.(10, 'Loading image for QR scan...');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    onProgress?.(30, 'Drawing QR canvas frame...');
    const canvas = document.createElement('canvas');
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    onProgress?.(60, 'Scanning QR matrix locally...');
    const decoded = decodeQrFromCanvas(canvas);
    onProgress?.(100, decoded ? 'QR code decoded' : 'No QR matrix found');
    return decoded;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Generates an HTML5 Canvas containing a crisp QR code for a given text/URL.
 * Used by /selftest to verify jsQR round-trips accurately.
 */
export async function generateQrCanvas(text: string): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, text, {
    width: 240,
    margin: 2,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  return canvas;
}

/**
 * Generates a high-contrast canvas containing known text for client-side OCR testing.
 */
export function generateOcrTestCanvas(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 42px Arial, Helvetica, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 28, 70);
  }
  return canvas;
}

/**
 * Runs Tesseract.js OCR locally in the browser on a File, Blob, Data URL, or HTMLCanvasElement.
 * Streams live completion percentages (0–100%) via onProgress.
 */
export async function runLocalOcr(
  source: File | Blob | string | HTMLCanvasElement,
  onProgress?: (pct: number, stage: string) => void,
  timeoutMs = 25_000,
): Promise<string> {
  onProgress?.(5, 'Starting local OCR engine...');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (!onProgress) return;
      const p = typeof m.progress === 'number' ? Math.round(m.progress * 100) : 0;
      if (m.status === 'loading tesseract core') {
        onProgress(Math.max(8, Math.round(p * 0.25)), 'Loading OCR core...');
      } else if (m.status === 'initializing tesseract') {
        onProgress(28, 'Initializing OCR engine...');
      } else if (m.status === 'loading language traineddata') {
        onProgress(30 + Math.round(p * 0.25), 'Loading English language data...');
      } else if (m.status === 'initializing api') {
        onProgress(58, 'Preparing OCR scanner...');
      } else if (m.status === 'recognizing text') {
        onProgress(60 + Math.round(p * 0.39), `Recognizing text (${p}%)...`);
      }
    },
  });

  let timer: number | undefined;
  try {
    const result = await Promise.race([
      worker.recognize(source),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new Error('Local OCR timed out. Try a clearer, smaller screenshot.')),
          timeoutMs,
        );
      }),
    ]);
    onProgress?.(100, 'OCR text extraction complete');
    return (result.data.text || '').trim();
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
    await worker.terminate().catch(() => {});
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image file.'));
    img.src = src;
  });
}
