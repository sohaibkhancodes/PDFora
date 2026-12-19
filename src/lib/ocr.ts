import { createWorker } from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { dataUrlToUint8Array, loadImage } from './utils';

export interface OcrLanguage {
  code: string;
  label: string;
}

export const OCR_LANGUAGES: OcrLanguage[] = [
  { code: 'eng', label: 'English' },
  { code: 'spa', label: 'Spanish (Español)' },
  { code: 'fra', label: 'French (Français)' },
  { code: 'deu', label: 'German (Deutsch)' },
  { code: 'ita', label: 'Italian (Italiano)' },
  { code: 'por', label: 'Portuguese (Português)' },
  { code: 'ara', label: 'Arabic (العربية)' },
  { code: 'urd', label: 'Urdu (اردو)' },
  { code: 'hin', label: 'Hindi (हिन्दी)' },
  { code: 'chi_sim', label: 'Chinese Simplified (简体中文)' },
  { code: 'jpn', label: 'Japanese (日本語)' },
  { code: 'kor', label: 'Korean (한국어)' },
  { code: 'rus', label: 'Russian (Русский)' },
  { code: 'nld', label: 'Dutch (Nederlands)' },
  { code: 'pol', label: 'Polish (Polski)' },
  { code: 'tur', label: 'Turkish (Türkçe)' },
];

export interface OcrWordBox {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  confidence: number;
  words: OcrWordBox[];
  imageDataUrl: string;
  imageWidth: number;
  imageHeight: number;
}

export async function runOcrOnImages(
  imageDataUrls: string[],
  language: string,
  onProgress?: (status: string, progress: number) => void
): Promise<OcrPageResult[]> {
  onProgress?.('Initializing OCR engine...', 5);
  const worker = await createWorker(language, 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round((m.progress || 0) * 100);
        onProgress?.(`Recognizing text (${pct}%)...`, pct);
      } else if (m.status === 'loading language traineddata') {
        onProgress?.(`Downloading ${language} language model...`, Math.round((m.progress || 0) * 100));
      }
    },
  });

  const results: OcrPageResult[] = [];
  try {
    for (let i = 0; i < imageDataUrls.length; i++) {
      const dataUrl = imageDataUrls[i];
      const img = await loadImage(dataUrl);
      onProgress?.(`Scanning page ${i + 1} of ${imageDataUrls.length}...`, Math.round((i / imageDataUrls.length) * 100));
      const { data } = await worker.recognize(dataUrl, {}, { blocks: true });

      const words: OcrWordBox[] = [];
      const anyData = data as unknown as {
        words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
        blocks?: Array<{
          paragraphs?: Array<{
            lines?: Array<{
              words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
            }>;
          }>;
        }>;
      };

      if (anyData.words && anyData.words.length > 0) {
        for (const w of anyData.words) {
          if (w.text?.trim() && w.bbox) words.push({ text: w.text, bbox: w.bbox });
        }
      } else if (anyData.blocks) {
        for (const b of anyData.blocks) {
          for (const p of b.paragraphs || []) {
            for (const l of p.lines || []) {
              for (const w of l.words || []) {
                if (w.text?.trim() && w.bbox) words.push({ text: w.text, bbox: w.bbox });
              }
            }
          }
        }
      }

      results.push({
        pageNumber: i + 1,
        text: data.text || '',
        confidence: data.confidence || 0,
        words,
        imageDataUrl: dataUrl,
        imageWidth: img.width,
        imageHeight: img.height,
      });
    }
  } finally {
    await worker.terminate();
  }

  return results;
}

/**
 * Generates a real searchable PDF by embedding each page image plus an invisible,
 * selectable & searchable Helvetica text layer positioned at each OCR word's bounding box.
 */
export async function buildSearchablePdf(pages: OcrPageResult[]): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const pageResult of pages) {
    const isPng = pageResult.imageDataUrl.startsWith('data:image/png');
    const imgBytes = dataUrlToUint8Array(pageResult.imageDataUrl);
    const embedded = isPng ? await pdfDoc.embedPng(imgBytes) : await pdfDoc.embedJpg(imgBytes);

    // Map image pixels onto a standard PDF point width (A4 width 595pt) preserving aspect ratio
    const pdfWidth = 595.28;
    const scale = pdfWidth / pageResult.imageWidth;
    const pdfHeight = pageResult.imageHeight * scale;

    const page = pdfDoc.addPage([pdfWidth, pdfHeight]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pdfWidth,
      height: pdfHeight,
    });

    // Draw invisible searchable text layer (opacity 0)
    for (const word of pageResult.words) {
      const boxH = Math.max(4, (word.bbox.y1 - word.bbox.y0) * scale);
      const x = word.bbox.x0 * scale;
      const y = pdfHeight - word.bbox.y1 * scale;
      // Strip non-WinAnsi characters safely so StandardFonts.Helvetica never throws
      const safeText = word.text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
      if (!safeText) continue;
      try {
        page.drawText(safeText, {
          x,
          y,
          size: Math.min(48, Math.max(4, boxH * 0.9)),
          font,
          color: rgb(0, 0, 0),
          opacity: 0,
        });
      } catch {
        // Ignore unencodable glyphs
      }
    }
  }

  const bytes = await pdfDoc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
