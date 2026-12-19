import * as pdfjsLib from 'pdfjs-dist';
// @ts-ignore — Vite ?url import for bundled worker
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export { pdfjsLib };

export async function closePdfProxy(pdf: { cleanup?: () => Promise<void> }): Promise<void> {
  if (typeof pdf.cleanup === 'function') {
    await pdf.cleanup().catch(() => {});
  }
}

export async function renderPdfPageToDataUrl(
  pdfBytes: ArrayBuffer | Uint8Array,
  pageNumber: number,
  scale = 1.5,
  format: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.9
): Promise<{ dataUrl: string; width: number; height: number }> {
  const data = pdfBytes instanceof Uint8Array ? pdfBytes.slice() : new Uint8Array(pdfBytes.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const dataUrl = canvas.toDataURL(format, quality);
  await closePdfProxy(pdf);
  return { dataUrl, width: canvas.width, height: canvas.height };
}

export async function renderAllPdfThumbnails(
  pdfBytes: ArrayBuffer | Uint8Array,
  scale = 0.45,
  onProgress?: (current: number, total: number) => void
): Promise<string[]> {
  const data = pdfBytes instanceof Uint8Array ? pdfBytes.slice() : new Uint8Array(pdfBytes.slice(0));
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const thumbs: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    thumbs.push(canvas.toDataURL('image/jpeg', 0.8));
    onProgress?.(i, pdf.numPages);
  }
  await closePdfProxy(pdf);
  return thumbs;
}

export async function getPdfPageCount(pdfBytes: ArrayBuffer | Uint8Array): Promise<number> {
  const data = pdfBytes instanceof Uint8Array ? pdfBytes.slice() : new Uint8Array(pdfBytes.slice(0));
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const count = pdf.numPages;
  await closePdfProxy(pdf);
  return count;
}
