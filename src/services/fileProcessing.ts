import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import type { SourceKind } from '../types/invoice';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const HEIC_TYPES = ['image/heic', 'image/heif'];
const MIN_TEXT_LAYER_CHARS = 40;

export interface PreparedSource {
  sourceKind: SourceKind;
  /** Data URL used for on-screen preview. */
  previewUrl: string;
  /** Image data URLs to run through OCR (one per page for scanned PDFs). */
  imagesForOcr: string[];
  /** Text already embedded in the file (text-layer PDFs), if any. */
  embeddedText: string;
}

async function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function convertHeicToJpeg(file: File): Promise<Blob> {
  const heic2any = (await import('heic2any')).default;
  const result = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
  return Array.isArray(result) ? result[0] : result;
}

async function renderPdfPageToDataUrl(page: pdfjsLib.PDFPageProxy, scale = 2): Promise<string> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create canvas context for PDF rendering');
  await page.render({ canvasContext: context, viewport, canvas }).promise;
  return canvas.toDataURL('image/png');
}

async function preparePdf(file: File): Promise<PreparedSource> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  let embeddedText = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
    embeddedText += pageText + '\n';
  }

  const hasTextLayer = embeddedText.trim().length >= MIN_TEXT_LAYER_CHARS;

  const firstPage = await pdf.getPage(1);
  const previewUrl = await renderPdfPageToDataUrl(firstPage, 1.5);

  if (hasTextLayer) {
    return { sourceKind: 'pdf-text', previewUrl, imagesForOcr: [], embeddedText };
  }

  const imagesForOcr: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    imagesForOcr.push(await renderPdfPageToDataUrl(page, 2));
  }

  return { sourceKind: 'pdf-scanned', previewUrl, imagesForOcr, embeddedText: '' };
}

/**
 * Re-encode any image (webp, heic-converted, png, huge jpeg) to a normalized
 * JPEG data URL, capped in size. Guarantees the vision model and OCR get a
 * format they can decode, and keeps payloads small enough for fast local inference.
 */
async function normalizeToJpeg(dataUrl: string, maxDim = 2000): Promise<string> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.9);
}

async function prepareImage(file: File): Promise<PreparedSource> {
  const isHeic = HEIC_TYPES.includes(file.type) || /\.hei[cf]$/i.test(file.name);
  const blob = isHeic ? await convertHeicToJpeg(file) : file;
  const rawDataUrl = await fileToDataUrl(blob);
  const dataUrl = await normalizeToJpeg(rawDataUrl).catch(() => rawDataUrl);
  return { sourceKind: 'image', previewUrl: dataUrl, imagesForOcr: [dataUrl], embeddedText: '' };
}

export async function prepareInvoiceSource(file: File): Promise<PreparedSource> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    return preparePdf(file);
  }
  return prepareImage(file);
}
