import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import { pdfjsLib, closePdfProxy } from './pdfWorker';
import { convertPdfToWordLayoutAware, type PdfToWordResult } from './pdfToWordEngine';
import { dataUrlToUint8Array, loadImage, readFileAsArrayBuffer, stripExtension } from './utils';
import type { EditorElement } from '../types';

function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16) || 0;
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function sanitizeWinAnsi(text: string): string {
  return text.replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function toBlob(bytes: Uint8Array, type = 'application/pdf'): Blob {
  return new Blob([bytes as BlobPart], { type });
}

// 1. MERGE PDF
export async function mergePdfs(
  files: File[],
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number }> {
  const merged = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    onProgress?.(`Merging ${files[i].name}...`, Math.round((i / files.length) * 90));
    const buf = await readFileAsArrayBuffer(files[i]);
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }
  onProgress?.('Saving merged PDF...', 96);
  const bytes = await merged.save();
  return { blob: toBlob(bytes), pageCount: merged.getPageCount() };
}

// 2. SPLIT PDF
export async function splitPdf(
  file: File,
  mode: 'all' | 'range',
  pageIndices: number[] = [],
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; filename: string; pageCount: number; isZip: boolean }> {
  const buf = await readFileAsArrayBuffer(file);
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const total = src.getPageCount();
  const baseName = stripExtension(file.name);

  if (mode === 'range') {
    if (pageIndices.length === 0) throw new Error('Please specify at least one valid page to extract.');
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, pageIndices);
    pages.forEach((p) => out.addPage(p));
    onProgress?.('Building split PDF...', 90);
    const bytes = await out.save();
    return {
      blob: toBlob(bytes),
      filename: `${baseName}_split.pdf`,
      pageCount: pages.length,
      isZip: false,
    };
  }

  // Split every page into its own PDF inside a ZIP
  const zip = new JSZip();
  for (let i = 0; i < total; i++) {
    onProgress?.(`Extracting page ${i + 1} of ${total}...`, Math.round(((i + 1) / total) * 90));
    const out = await PDFDocument.create();
    const [copied] = await out.copyPages(src, [i]);
    out.addPage(copied);
    const bytes = await out.save();
    zip.file(`${baseName}_page_${String(i + 1).padStart(3, '0')}.pdf`, bytes);
  }
  onProgress?.('Creating ZIP archive...', 95);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    filename: `${baseName}_pages.zip`,
    pageCount: total,
    isZip: true,
  };
}

// 3. COMPRESS PDF
export async function compressPdf(
  file: File,
  level: 'low' | 'medium' | 'high',
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number; originalSize: number; compressedSize: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const originalSize = file.size;

  // Low: lossless re-save with object streams
  if (level === 'low') {
    onProgress?.('Optimizing PDF structure...', 50);
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
    const bytes = await doc.save({ useObjectStreams: true });
    return {
      blob: toBlob(bytes),
      pageCount: doc.getPageCount(),
      originalSize,
      compressedSize: bytes.byteLength,
    };
  }

  // Medium/High: rasterize pages at reduced scale & JPEG quality for guaranteed size reduction on heavy PDFs
  const scale = level === 'high' ? 1.0 : 1.4;
  const quality = level === 'high' ? 0.52 : 0.72;
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  const out = await PDFDocument.create();

  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(`Compressing page ${i} of ${pdf.numPages}...`, Math.round((i / pdf.numPages) * 90));
    const page = await pdf.getPage(i);
    const origViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(renderViewport.width);
    canvas.height = Math.ceil(renderViewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;

    const jpgDataUrl = canvas.toDataURL('image/jpeg', quality);
    const jpgBytes = dataUrlToUint8Array(jpgDataUrl);
    const img = await out.embedJpg(jpgBytes);
    const outPage = out.addPage([origViewport.width, origViewport.height]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });
  }

  const pageCount = pdf.numPages;
  await closePdfProxy(pdf);
  onProgress?.('Saving compressed PDF...', 96);
  const bytes = await out.save({ useObjectStreams: true });

  // Never accidentally return a larger file on tiny text-only PDFs — fall back to lossless optimization
  if (bytes.byteLength >= originalSize) {
    const losslessDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
    const losslessBytes = await losslessDoc.save({ useObjectStreams: true });
    return {
      blob: toBlob(losslessBytes),
      pageCount,
      originalSize,
      compressedSize: losslessBytes.byteLength,
    };
  }

  return {
    blob: toBlob(bytes),
    pageCount,
    originalSize,
    compressedSize: bytes.byteLength,
  };
}

// 4. PDF TO WORD (.docx) — Dual-mode engine (Editable Mode + Visual Fidelity Mode)
export async function pdfToWord(
  file: File,
  onProgress?: (status: string, pct: number) => void,
  options?: { mode?: 'editable' | 'visual-fidelity'; enableOcrFallback?: boolean; ocrLanguage?: string }
): Promise<PdfToWordResult> {
  return convertPdfToWordLayoutAware(file, options, onProgress);
}

// 5. WORD TO PDF (.docx -> .pdf)
export async function wordToPdf(
  file: File,
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number }> {
  onProgress?.('Reading Word document...', 25);
  const buf = await readFileAsArrayBuffer(file);
  const result = await mammoth.extractRawText({ arrayBuffer: buf });
  const text = result.value || '';

  onProgress?.('Formatting PDF pages...', 65);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  let y = margin + 10;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);

  const paragraphs = text.split(/\r?\n/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      y += 10;
      if (y > pageHeight - margin) {
        doc.addPage();
        y = margin + 10;
      }
      continue;
    }
    const wrapped = doc.splitTextToSize(trimmed, maxWidth);
    for (const line of wrapped) {
      if (y > pageHeight - margin) {
        doc.addPage();
        y = margin + 10;
      }
      doc.text(line, margin, y);
      y += 16;
    }
    y += 6;
  }

  onProgress?.('Finalizing PDF...', 95);
  const pageCount = doc.getNumberOfPages();
  const blob = doc.output('blob');
  return { blob, pageCount };
}

// 6. PDF TO JPG
export async function pdfToJpg(
  file: File,
  scale = 2,
  quality = 0.92,
  onProgress?: (status: string, pct: number) => void
): Promise<{ images: Array<{ name: string; dataUrl: string; blob: Blob }>; zipBlob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const baseName = stripExtension(file.name);
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  const zip = new JSZip();
  const images: Array<{ name: string; dataUrl: string; blob: Blob }> = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(`Rendering page ${i} of ${pdf.numPages}...`, Math.round((i / pdf.numPages) * 90));
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const imgBytes = dataUrlToUint8Array(dataUrl);
    const name = `${baseName}_page_${String(i).padStart(3, '0')}.jpg`;
    zip.file(name, imgBytes);
    images.push({ name, dataUrl, blob: toBlob(imgBytes, 'image/jpeg') });
  }

  const pageCount = pdf.numPages;
  await closePdfProxy(pdf);
  onProgress?.('Packaging ZIP archive...', 95);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return { images, zipBlob, pageCount };
}

// 7. JPG / IMAGES TO PDF
export async function imagesToPdf(
  sources: Array<{ file?: File; dataUrl?: string; name?: string }>,
  options: {
    pageSize: 'a4' | 'letter' | 'fit';
    orientation: 'portrait' | 'landscape' | 'auto';
    margin: number;
  } = { pageSize: 'a4', orientation: 'portrait', margin: 20 },
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number }> {
  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < sources.length; i++) {
    onProgress?.(`Adding image ${i + 1} of ${sources.length}...`, Math.round(((i + 1) / sources.length) * 92));
    const item = sources[i];
    let imgDataUrl = item.dataUrl;
    if (!imgDataUrl && item.file) {
      imgDataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = () => reject(r.error);
        r.readAsDataURL(item.file!);
      });
    }
    if (!imgDataUrl) continue;

    // Convert WebP / unusual formats cleanly to JPEG via canvas
    let bytes: Uint8Array;
    let isPng = imgDataUrl.startsWith('data:image/png');
    if (isPng) {
      bytes = dataUrlToUint8Array(imgDataUrl);
    } else if (imgDataUrl.startsWith('data:image/jpeg') || imgDataUrl.startsWith('data:image/jpg')) {
      bytes = dataUrlToUint8Array(imgDataUrl);
    } else {
      const imgEl = await loadImage(imgDataUrl);
      const c = document.createElement('canvas');
      c.width = imgEl.width;
      c.height = imgEl.height;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(imgEl, 0, 0);
      bytes = dataUrlToUint8Array(c.toDataURL('image/jpeg', 0.93));
      isPng = false;
    }

    const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
    const iw = embedded.width;
    const ih = embedded.height;

    if (options.pageSize === 'fit') {
      const page = pdfDoc.addPage([iw + options.margin * 2, ih + options.margin * 2]);
      page.drawImage(embedded, { x: options.margin, y: options.margin, width: iw, height: ih });
    } else {
      const baseW = options.pageSize === 'a4' ? 595.28 : 612;
      const baseH = options.pageSize === 'a4' ? 841.89 : 792;
      const isLand =
        options.orientation === 'landscape' || (options.orientation === 'auto' && iw > ih);
      const pw = isLand ? baseH : baseW;
      const ph = isLand ? baseW : baseH;
      const availW = pw - options.margin * 2;
      const availH = ph - options.margin * 2;
      const scale = Math.min(availW / iw, availH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const page = pdfDoc.addPage([pw, ph]);
      page.drawImage(embedded, {
        x: (pw - dw) / 2,
        y: (ph - dh) / 2,
        width: dw,
        height: dh,
      });
    }
  }

  onProgress?.('Finalizing PDF...', 97);
  const bytes = await pdfDoc.save();
  return { blob: toBlob(bytes), pageCount: pdfDoc.getPageCount() };
}

// 8. EXCEL TO PDF
export async function excelToPdf(
  file: File,
  orientation: 'portrait' | 'landscape' = 'landscape',
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number; sheetCount: number }> {
  onProgress?.('Reading spreadsheet...', 25);
  const buf = await readFileAsArrayBuffer(file);
  const workbook = XLSX.read(buf, { type: 'array' });
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });

  workbook.SheetNames.forEach((sheetName, idx) => {
    onProgress?.(`Converting sheet "${sheetName}"...`, Math.round(((idx + 1) / workbook.SheetNames.length) * 85));
    if (idx > 0) doc.addPage();
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '' });
    if (rows.length === 0) return;

    doc.setFontSize(13);
    doc.setTextColor(79, 70, 229);
    doc.text(sheetName, 40, 36);

    const head = [rows[0].map((v) => String(v ?? ''))];
    const body = rows.slice(1).map((r) => r.map((v) => String(v ?? '')));

    autoTable(doc, {
      head,
      body,
      startY: 50,
      styles: { fontSize: 8.5, cellPadding: 5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 32, right: 32 },
    });
  });

  onProgress?.('Generating PDF...', 96);
  return {
    blob: doc.output('blob'),
    pageCount: doc.getNumberOfPages(),
    sheetCount: workbook.SheetNames.length,
  };
}

// 8b. POWERPOINT TO PDF (.pptx -> .pdf)
export async function pptxToPdf(
  file: File,
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number; slideCount: number }> {
  onProgress?.('Opening PowerPoint archive...', 15);
  const buf = await readFileAsArrayBuffer(file);
  const zip = await JSZip.loadAsync(buf);

  // Determine slide size from ppt/presentation.xml (default 16:9 widescreen 960x540 pt)
  let slideW = 720;
  let slideH = 405;
  const presXmlFile = zip.file('ppt/presentation.xml');
  if (presXmlFile) {
    const presXml = await presXmlFile.async('string');
    const szMatch = presXml.match(/<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
    if (szMatch) {
      // 1 pt = 12700 EMU
      slideW = Math.max(200, Math.round(Number(szMatch[1]) / 12700));
      slideH = Math.max(150, Math.round(Number(szMatch[2]) / 12700));
    }
  }

  // Gather slides sorted numerically: slide1.xml, slide2.xml, ...
  const slidePaths = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error('No slides found. Please upload a valid .pptx PowerPoint file.');
  }

  const doc = new jsPDF({
    orientation: slideW >= slideH ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [slideW, slideH],
  });

  const parser = new DOMParser();

  for (let i = 0; i < slidePaths.length; i++) {
    onProgress?.(`Converting slide ${i + 1} of ${slidePaths.length}...`, Math.round(20 + (i / slidePaths.length) * 70));
    if (i > 0) doc.addPage([slideW, slideH], slideW >= slideH ? 'landscape' : 'portrait');

    // Subtle crisp slide background & top accent bar
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, slideW, slideH, 'F');
    doc.setFillColor(79, 70, 229);
    doc.rect(0, 0, slideW, 6, 'F');

    const slidePath = slidePaths[i];
    const xmlStr = await zip.file(slidePath)!.async('string');
    const xml = parser.parseFromString(xmlStr, 'application/xml');

    // Extract text paragraphs preserving title vs body
    const spNodes = Array.from(xml.getElementsByTagName('p:sp'));
    let y = 44;
    const marginX = 42;
    const maxW = slideW - marginX * 2;

    for (let sIdx = 0; sIdx < spNodes.length; sIdx++) {
      const sp = spNodes[sIdx];
      const paragraphs = Array.from(sp.getElementsByTagName('a:p'));
      const isTitle = sIdx === 0 || /title/i.test(sp.innerHTML || '');

      for (const p of paragraphs) {
        const textRuns = Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '');
        const lineText = textRuns.join('').trim();
        if (!lineText) continue;

        doc.setFont('helvetica', isTitle ? 'bold' : 'normal');
        doc.setFontSize(isTitle ? 22 : 13);
        doc.setTextColor(isTitle ? 15 : 51, isTitle ? 23 : 65, isTitle ? 42 : 85);

        const wrapped = doc.splitTextToSize(lineText, maxW);
        for (const wLine of wrapped) {
          if (y > slideH - 36) break;
          doc.text(wLine, marginX, y);
          y += isTitle ? 28 : 19;
        }
        y += isTitle ? 10 : 6;
      }
    }

    // Extract any embedded media images referenced by this slide's .rels file
    const relPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    const relFile = zip.file(relPath);
    if (relFile && y < slideH - 80) {
      const relStr = await relFile.async('string');
      const mediaRefs = [...relStr.matchAll(/Target="\.\.\/media\/([^"]+)"/gi)].map((m) => m[1]);
      for (const mediaName of mediaRefs.slice(0, 2)) {
        const mediaEntry = zip.file(`ppt/media/${mediaName}`);
        if (!mediaEntry) continue;
        const ext = mediaName.split('.').pop()?.toLowerCase() || '';
        if (!['png', 'jpg', 'jpeg'].includes(ext)) continue;
        try {
          const b64 = await mediaEntry.async('base64');
          const mime = ext === 'png' ? 'PNG' : 'JPEG';
          const dataUrl = `data:image/${ext === 'png' ? 'png' : 'jpeg'};base64,${b64}`;
          const img = await loadImage(dataUrl);
          const availH = Math.max(80, slideH - y - 34);
          const scale = Math.min(maxW / img.width, availH / img.height, 1);
          const dw = img.width * scale;
          const dh = img.height * scale;
          doc.addImage(dataUrl, mime, (slideW - dw) / 2, y + 6, dw, dh);
          y += dh + 14;
        } catch {
          // skip unreadable media
        }
      }
    }

    // Slide number footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184);
    doc.text(`${i + 1} / ${slidePaths.length}`, slideW - 42, slideH - 14, { align: 'right' });
  }

  onProgress?.('Finalizing PDF...', 96);
  return {
    blob: doc.output('blob'),
    pageCount: doc.getNumberOfPages(),
    slideCount: slidePaths.length,
  };
}

// 9. ROTATE PDF
export async function rotatePdf(
  file: File,
  rotations: number[] | number
): Promise<{ blob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const pages = doc.getPages();
  pages.forEach((page, idx) => {
    const add = Array.isArray(rotations) ? rotations[idx] || 0 : rotations;
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + add) % 360));
  });
  const bytes = await doc.save();
  return { blob: toBlob(bytes), pageCount: pages.length };
}

// 10. PROTECT PDF (Real AES-256 encryption via @cantoo/pdf-lib!)
export async function protectPdf(
  file: File,
  userPassword: string,
  ownerPassword?: string,
  permissions?: {
    printing?: boolean;
    copying?: boolean;
    modifying?: boolean;
    annotating?: boolean;
  }
): Promise<{ blob: Blob; pageCount: number }> {
  if (!userPassword.trim()) throw new Error('Please enter a password to protect this PDF.');
  const buf = await readFileAsArrayBuffer(file);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  doc.encrypt({
    userPassword,
    ownerPassword: ownerPassword?.trim() || userPassword,
    permissions: {
      printing: permissions?.printing === false ? false : 'highResolution',
      copying: permissions?.copying !== false,
      modifying: permissions?.modifying !== false,
      annotating: permissions?.annotating !== false,
    },
  });
  const bytes = await doc.save();
  return { blob: toBlob(bytes), pageCount: doc.getPageCount() };
}

// 11. UNLOCK PDF
export async function unlockPdf(
  file: File,
  password: string
): Promise<{ blob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  try {
    const doc = await PDFDocument.load(buf, { password });
    // Copy pages into a brand new unencrypted PDFDocument
    const out = await PDFDocument.create();
    const pages = await out.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    const bytes = await out.save();
    return { blob: toBlob(bytes), pageCount: out.getPageCount() };
  } catch (err) {
    const msg = (err as Error)?.message || '';
    if (/password|encrypt|decrypt/i.test(msg)) {
      throw new Error('Incorrect password or unsupported encryption algorithm. Please double-check your password.');
    }
    throw err;
  }
}

// 12. ORGANIZE PDF (reorder, duplicate, rotate, delete)
export async function organizePdf(
  file: File,
  plan: Array<{ originalIndex: number; rotation: number }>
): Promise<{ blob: Blob; pageCount: number }> {
  if (plan.length === 0) throw new Error('Cannot save a PDF with zero pages.');
  const buf = await readFileAsArrayBuffer(file);
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  for (const item of plan) {
    const [copied] = await out.copyPages(src, [item.originalIndex]);
    const current = copied.getRotation().angle;
    copied.setRotation(degrees((current + item.rotation) % 360));
    out.addPage(copied);
  }
  const bytes = await out.save();
  return { blob: toBlob(bytes), pageCount: out.getPageCount() };
}

// 13. DELETE & EXTRACT PAGES
export async function deleteOrExtractPages(
  file: File,
  mode: 'delete' | 'extract',
  selectedIndices: number[]
): Promise<{ blob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const total = src.getPageCount();
  const selSet = new Set(selectedIndices);
  const keepIndices =
    mode === 'extract'
      ? selectedIndices.filter((i) => i >= 0 && i < total)
      : Array.from({ length: total }, (_, i) => i).filter((i) => !selSet.has(i));

  if (keepIndices.length === 0) {
    throw new Error(mode === 'extract' ? 'Select at least one page to extract.' : 'You cannot delete every page.');
  }

  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, keepIndices);
  pages.forEach((p) => out.addPage(p));
  const bytes = await out.save();
  return { blob: toBlob(bytes), pageCount: out.getPageCount() };
}

// 14. ADD WATERMARK
export async function watermarkPdf(
  file: File,
  options: {
    type: 'text' | 'image';
    text?: string;
    fontSize?: number;
    color?: string;
    opacity?: number;
    rotation?: number;
    imageDataUrl?: string;
    imageScale?: number;
    position?: 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'tile';
  }
): Promise<{ blob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const opacity = options.opacity ?? 0.28;
  const angle = options.rotation ?? -45;
  const pos = options.position ?? 'center';

  let embeddedImg: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (options.type === 'image' && options.imageDataUrl) {
    const isPng = options.imageDataUrl.startsWith('data:image/png');
    const bytes = dataUrlToUint8Array(options.imageDataUrl);
    embeddedImg = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  }

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    if (options.type === 'text' && options.text?.trim()) {
      const text = sanitizeWinAnsi(options.text.trim()) || 'WATERMARK';
      const size = options.fontSize ?? 48;
      const { r, g, b } = hexToRgb01(options.color ?? '#4f46e5');
      const textWidth = font.widthOfTextAtSize(text, size);

      if (pos === 'tile') {
        for (let y = 80; y < height; y += 190) {
          for (let x = 40; x < width; x += Math.max(180, textWidth + 90)) {
            page.drawText(text, {
              x,
              y,
              size,
              font,
              color: rgb(r, g, b),
              opacity,
              rotate: degrees(angle),
            });
          }
        }
      } else {
        const rad = (angle * Math.PI) / 180;
        let x = width / 2 - (textWidth / 2) * Math.cos(rad) + (size / 4) * Math.sin(rad);
        let y = height / 2 - (textWidth / 2) * Math.sin(rad) - (size / 4) * Math.cos(rad);
        if (pos === 'top-left') { x = 40; y = height - size - 40; }
        else if (pos === 'top-right') { x = width - textWidth - 40; y = height - size - 40; }
        else if (pos === 'bottom-left') { x = 40; y = 40; }
        else if (pos === 'bottom-right') { x = width - textWidth - 40; y = 40; }
        page.drawText(text, {
          x,
          y,
          size,
          font,
          color: rgb(r, g, b),
          opacity,
          rotate: degrees(angle),
        });
      }
    } else if (embeddedImg) {
      const scale = options.imageScale ?? 0.35;
      const iw = embeddedImg.width * scale;
      const ih = embeddedImg.height * scale;
      page.drawImage(embeddedImg, {
        x: (width - iw) / 2,
        y: (height - ih) / 2,
        width: iw,
        height: ih,
        opacity,
        rotate: degrees(angle),
      });
    }
  }

  const bytes = await doc.save();
  return { blob: toBlob(bytes), pageCount: doc.getPageCount() };
}

// 15. ADD PAGE NUMBERS
export async function addPageNumbers(
  file: File,
  options: {
    position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left';
    format: 'page-n-of-total' | 'n-slash-total' | 'n-only';
    fontSize: number;
    startFrom: number;
    margin: number;
    color: string;
  }
): Promise<{ blob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const { r, g, b } = hexToRgb01(options.color || '#334155');

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const num = idx + (options.startFrom || 1);
    const totalNum = total + (options.startFrom || 1) - 1;
    const label =
      options.format === 'page-n-of-total'
        ? `Page ${num} of ${totalNum}`
        : options.format === 'n-slash-total'
        ? `${num} / ${totalNum}`
        : `${num}`;
    const textW = font.widthOfTextAtSize(label, options.fontSize);

    let x = (width - textW) / 2;
    let y = options.margin;
    if (options.position.includes('left')) x = options.margin;
    if (options.position.includes('right')) x = width - textW - options.margin;
    if (options.position.startsWith('top')) y = height - options.margin - options.fontSize;

    page.drawText(label, { x, y, size: options.fontSize, font, color: rgb(r, g, b) });
  });

  const bytes = await doc.save();
  return { blob: toBlob(bytes), pageCount: total };
}

// 16. REPAIR PDF
export async function repairPdf(
  file: File,
  onProgress?: (status: string, pct: number) => void
): Promise<{ blob: Blob; pageCount: number; method: 'structural' | 'raster-recovery' }> {
  const buf = await readFileAsArrayBuffer(file);

  // Attempt 1: Structural rebuild via pdf-lib (fixes xref table, streams, minor corruption)
  try {
    onProgress?.('Analyzing & rebuilding PDF structure...', 35);
    const src = await PDFDocument.load(buf, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    onProgress?.('Writing repaired cross-reference table...', 85);
    const bytes = await out.save({ useObjectStreams: false });
    return { blob: toBlob(bytes), pageCount: out.getPageCount(), method: 'structural' };
  } catch {
    // Attempt 2: Lenient PDF.js raster recovery
    onProgress?.('Running deep visual page recovery...', 45);
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(`Recovering page ${i} of ${pdf.numPages}...`, Math.round(45 + (i / pdf.numPages) * 48));
      const page = await pdf.getPage(i);
      const origVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1.8 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      const jpgBytes = dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.9));
      const img = await out.embedJpg(jpgBytes);
      const newPage = out.addPage([origVp.width, origVp.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
    }
    const pageCount = pdf.numPages;
    await closePdfProxy(pdf);
    const bytes = await out.save();
    return { blob: toBlob(bytes), pageCount, method: 'raster-recovery' };
  }
}

// MODULE 4: EXPORT EDITED PDF
export async function exportEditedPdf(
  file: File,
  pageOrder: number[], // original 0-based indices
  elements: EditorElement[],
  watermark?: { text: string; opacity: number; color: string }
): Promise<{ blob: Blob; pageCount: number }> {
  const buf = await readFileAsArrayBuffer(file);
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await out.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageOrder.length; i++) {
    const [copied] = await out.copyPages(src, [pageOrder[i]]);
    out.addPage(copied);
  }

  const pages = out.getPages();

  // Optional watermark across all pages
  if (watermark && watermark.text.trim()) {
    const { r, g, b } = hexToRgb01(watermark.color || '#6366f1');
    const safeWm = sanitizeWinAnsi(watermark.text.trim());
    if (safeWm) {
      for (const p of pages) {
        const { width, height } = p.getSize();
        p.drawText(safeWm, {
          x: width * 0.18,
          y: height * 0.48,
          size: 46,
          font,
          color: rgb(r, g, b),
          opacity: watermark.opacity ?? 0.2,
          rotate: degrees(-35),
        });
      }
    }
  }

  for (const el of elements) {
    const page = pages[el.pageIndex];
    if (!page) continue;
    const { width, height } = page.getSize();
    const px = el.x * width;
    const py = height - (el.y + el.height) * height;
    const pw = el.width * width;
    const ph = el.height * height;
    const { r, g, b } = hexToRgb01(el.color || '#1e293b');
    const op = el.opacity ?? 1;

    if (el.type === 'text' && el.text) {
      const fSize = el.fontSize ?? 16;
      const safe = sanitizeWinAnsi(el.text);
      page.drawText(safe, {
        x: px,
        y: height - el.y * height - fSize,
        size: fSize,
        font: regularFont,
        color: rgb(r, g, b),
        opacity: op,
      });
    } else if (el.type === 'note' && el.text) {
      page.drawRectangle({
        x: px,
        y: py,
        width: Math.max(120, pw),
        height: Math.max(46, ph),
        color: rgb(1, 0.96, 0.65),
        borderColor: rgb(0.9, 0.72, 0.15),
        borderWidth: 1,
        opacity: 0.94,
      });
      const safe = sanitizeWinAnsi(el.text);
      page.drawText(safe.slice(0, 60), {
        x: px + 8,
        y: py + Math.max(46, ph) - 18,
        size: 10,
        font: regularFont,
        color: rgb(0.25, 0.2, 0.05),
      });
    } else if ((el.type === 'image' || el.type === 'signature') && el.dataUrl) {
      const isPng = el.dataUrl.startsWith('data:image/png');
      const imgBytes = dataUrlToUint8Array(el.dataUrl);
      const img = isPng ? await out.embedPng(imgBytes) : await out.embedJpg(imgBytes);
      page.drawImage(img, { x: px, y: py, width: pw, height: ph, opacity: op });
    } else if (el.type === 'highlight') {
      page.drawRectangle({
        x: px,
        y: py,
        width: pw,
        height: ph,
        color: rgb(r, g, b),
        opacity: el.opacity ?? 0.35,
      });
    } else if (el.type === 'rect') {
      page.drawRectangle({
        x: px,
        y: py,
        width: pw,
        height: ph,
        borderColor: rgb(r, g, b),
        borderWidth: el.strokeWidth ?? 2,
        opacity: op,
      });
    } else if (el.type === 'circle') {
      page.drawEllipse({
        x: px + pw / 2,
        y: py + ph / 2,
        xScale: Math.abs(pw) / 2,
        yScale: Math.abs(ph) / 2,
        borderColor: rgb(r, g, b),
        borderWidth: el.strokeWidth ?? 2,
        opacity: op,
      });
    } else if (el.type === 'line' || el.type === 'arrow') {
      const sx = el.x * width;
      const sy = height - el.y * height;
      const ex = (el.x + el.width) * width;
      const ey = height - (el.y + el.height) * height;
      page.drawLine({
        start: { x: sx, y: sy },
        end: { x: ex, y: ey },
        thickness: el.strokeWidth ?? 2.5,
        color: rgb(r, g, b),
        opacity: op,
      });
      if (el.type === 'arrow') {
        const ang = Math.atan2(ey - sy, ex - sx);
        const len = 10;
        page.drawLine({
          start: { x: ex, y: ey },
          end: { x: ex - len * Math.cos(ang - 0.5), y: ey - len * Math.sin(ang - 0.5) },
          thickness: el.strokeWidth ?? 2.5,
          color: rgb(r, g, b),
        });
        page.drawLine({
          start: { x: ex, y: ey },
          end: { x: ex - len * Math.cos(ang + 0.5), y: ey - len * Math.sin(ang + 0.5) },
          thickness: el.strokeWidth ?? 2.5,
          color: rgb(r, g, b),
        });
      }
    } else if (el.type === 'draw' && el.points && el.points.length > 1) {
      for (let k = 1; k < el.points.length; k++) {
        const p1 = el.points[k - 1];
        const p2 = el.points[k];
        page.drawLine({
          start: { x: p1.x * width, y: height - p1.y * height },
          end: { x: p2.x * width, y: height - p2.y * height },
          thickness: el.strokeWidth ?? 2.5,
          color: rgb(r, g, b),
          opacity: op,
        });
      }
    }
  }

  const bytes = await out.save();
  return { blob: toBlob(bytes), pageCount: pages.length };
}
