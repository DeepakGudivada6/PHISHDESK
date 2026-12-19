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

export async function decodeQrFromFile(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return decodeQrFromCanvas(canvas);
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
 */
export async function runLocalOcr(
  source: File | Blob | string | HTMLCanvasElement,
): Promise<string> {
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(source);
    return (result.data.text || '').trim();
  } finally {
    await worker.terminate();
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
