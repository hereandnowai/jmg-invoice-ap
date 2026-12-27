import { createWorker } from 'tesseract.js';

export interface OcrResult {
  text: string;
  confidence: number;
}

let workerPromise: ReturnType<typeof createWorker> | null = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng');
  }
  return workerPromise;
}

export async function ocrImages(images: string[]): Promise<OcrResult> {
  const worker = await getWorker();
  let text = '';
  let confidenceTotal = 0;

  for (const image of images) {
    const { data } = await worker.recognize(image);
    text += data.text + '\n';
    confidenceTotal += data.confidence;
  }

  return {
    text: text.trim(),
    confidence: images.length ? confidenceTotal / images.length : 0,
  };
}

export async function terminateOcrWorker(): Promise<void> {
  if (workerPromise) {
    const worker = await workerPromise;
    await worker.terminate();
    workerPromise = null;
  }
}
