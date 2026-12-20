import {
  AlignmentType,
  BorderStyle,
  Document as DocxDocument,
  HeadingLevel,
  Packer,
  PageBreak,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  ShadingType,
} from 'docx';
import { pdfjsLib, closePdfProxy } from './pdfWorker';
import { runOcrOnImages } from './ocr';
import { readFileAsArrayBuffer } from './utils';

interface TextSpan {
  str: string;
  x: number;
  y: number; // PDF bottom-up Y
  top: number; // Top-down Y
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
}

interface TextLine {
  top: number;
  bottom: number;
  left: number;
  right: number;
  avgFontSize: number;
  spans: TextSpan[];
  text: string;
  bold: boolean;
}

export interface PdfToWordResult {
  blob: Blob;
  pageCount: number;
  tablesDetected: number;
  multiColumnPages: number;
  ocrPages: number;
  fontsDetected: string[];
}

function mapPdfFontToWord(rawName: string, styleFamily?: string): {
  family: string;
  bold: boolean;
  italic: boolean;
} {
  const combined = `${rawName || ''} ${styleFamily || ''}`.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi|medi(?!um)?|[-_]bd\b/.test(combined);
  const italic = /italic|oblique|slant|[-_]it\b/.test(combined);

  let family = 'Calibri';
  if (/times|serif|georgia|garamond|cambria|palatino|bookman|century|minion|nimbusrom/i.test(combined)) {
    family = /georgia/i.test(combined) ? 'Georgia' : 'Times New Roman';
  } else if (/courier|mono|consolas|menlo|fixed|sourcecode|dejavusansmono/i.test(combined)) {
    family = 'Courier New';
  } else if (/arial|helvetica|liberation|sans|roboto|inter|verdana|tahoma|calibri|opensans|lato/i.test(combined)) {
    family = /verdana/i.test(combined) ? 'Verdana' : /calibri/i.test(combined) ? 'Calibri' : 'Arial';
  }

  return { family, bold, italic };
}

function ptToTwip(pt: number): number {
  return Math.max(0, Math.round(pt * 20));
}

function groupSpansIntoLines(spans: TextSpan[], tolerance = 3.5): TextLine[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => a.top - b.top || a.x - b.x);
  const rawLines: TextSpan[][] = [];

  for (const sp of sorted) {
    const last = rawLines[rawLines.length - 1];
    if (last && Math.abs(last[0].top - sp.top) <= Math.max(tolerance, last[0].fontSize * 0.42)) {
      last.push(sp);
    } else {
      rawLines.push([sp]);
    }
  }

  return rawLines
    .map((group) => {
      const ordered = group.sort((a, b) => a.x - b.x);
      const text = ordered
        .map((s) => s.str)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      const left = Math.min(...ordered.map((s) => s.x));
      const right = Math.max(...ordered.map((s) => s.x + s.width));
      const top = Math.min(...ordered.map((s) => s.top));
      const bottom = Math.max(...ordered.map((s) => s.top + s.height));
      const avgFontSize =
        ordered.reduce((sum, s) => sum + s.fontSize * Math.max(1, s.str.length), 0) /
        Math.max(1, ordered.reduce((sum, s) => sum + Math.max(1, s.str.length), 0));
      const boldChars = ordered.filter((s) => s.bold).reduce((sum, s) => sum + s.str.trim().length, 0);
      const totalChars = ordered.reduce((sum, s) => sum + s.str.trim().length, 0);
      return {
        top,
        bottom,
        left,
        right,
        avgFontSize,
        spans: ordered,
        text,
        bold: totalChars > 0 && boldChars / totalChars > 0.65,
      };
    })
    .filter((l) => l.text.length > 0);
}

/**
 * Splits a line's spans into visual horizontal cells wherever the gap between adjacent spans
 * exceeds a clear tabular threshold.
 */
function splitLineIntoCells(line: TextLine): Array<{ text: string; left: number; right: number; spans: TextSpan[] }> {
  const cells: Array<{ text: string; left: number; right: number; spans: TextSpan[] }> = [];
  let current: TextSpan[] = [];

  for (const sp of line.spans) {
    if (!sp.str.trim() && current.length === 0) continue;
    if (current.length === 0) {
      current.push(sp);
      continue;
    }
    const prev = current[current.length - 1];
    const gap = sp.x - (prev.x + prev.width);
    const cellGapThreshold = Math.max(11, Math.min(prev.fontSize, sp.fontSize) * 1.15);
    if (gap >= cellGapThreshold) {
      const txt = current.map((s) => s.str).join('').replace(/\s+/g, ' ').trim();
      if (txt) {
        cells.push({
          text: txt,
          left: Math.min(...current.map((s) => s.x)),
          right: Math.max(...current.map((s) => s.x + s.width)),
          spans: [...current],
        });
      }
      current = [sp];
    } else {
      current.push(sp);
    }
  }

  if (current.length > 0) {
    const txt = current.map((s) => s.str).join('').replace(/\s+/g, ' ').trim();
    if (txt) {
      cells.push({
        text: txt,
        left: Math.min(...current.map((s) => s.x)),
        right: Math.max(...current.map((s) => s.x + s.width)),
        spans: current,
      });
    }
  }

  return cells;
}

/**
 * Detects a vertical whitespace gutter indicating a 2-column academic/editorial layout.
 * Returns the X coordinate of the gutter center if found, otherwise null.
 */
function detectTwoColumnGutter(lines: TextLine[], pageWidth: number): number | null {
  if (lines.length < 8) return null;
  const searchStart = Math.floor(pageWidth * 0.34);
  const searchEnd = Math.ceil(pageWidth * 0.66);
  const bins = pageWidth;
  const occupancy = new Float32Array(bins);

  // Use individual span coverage rather than full line width
  let multiSpanRows = 0;
  for (const line of lines) {
    const cells = splitLineIntoCells(line);
    const hasLeft = cells.some((c) => c.right < pageWidth * 0.52);
    const hasRight = cells.some((c) => c.left > pageWidth * 0.48);
    if (hasLeft && hasRight && cells.length >= 2) multiSpanRows++;
    for (const sp of line.spans) {
      if (!sp.str.trim()) continue;
      const sx = Math.max(0, Math.floor(sp.x));
      const ex = Math.min(bins - 1, Math.ceil(sp.x + sp.width));
      for (let x = sx; x <= ex; x++) occupancy[x] += 1;
    }
  }

  // Must actually have significant content split across both sides
  if (multiSpanRows < Math.max(4, lines.length * 0.35)) return null;

  // Find widest low-occupancy vertical band in the middle third of the page
  let bestStart = -1;
  let bestEnd = -1;
  let curStart = -1;
  const maxAllowed = Math.max(1, Math.floor(lines.length * 0.1));

  for (let x = searchStart; x < searchEnd; x++) {
    if (occupancy[x] <= maxAllowed) {
      if (curStart === -1) curStart = x;
    } else if (curStart !== -1) {
      if (x - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = x;
      }
      curStart = -1;
    }
  }
  if (curStart !== -1 && searchEnd - curStart > bestEnd - bestStart) {
    bestStart = curStart;
    bestEnd = searchEnd;
  }

  const gutterWidth = bestEnd - bestStart;
  if (gutterWidth >= 10) {
    return (bestStart + bestEnd) / 2;
  }
  return null;
}

function buildTextRunsFromSpans(spans: TextSpan[], defaultSizePt: number): TextRun[] {
  const runs: TextRun[] = [];
  for (let i = 0; i < spans.length; i++) {
    const sp = spans[i];
    if (!sp.str) continue;
    const prev = i > 0 ? spans[i - 1] : null;
    let prefix = '';
    if (prev) {
      const gap = sp.x - (prev.x + prev.width);
      if (gap > Math.max(1.5, sp.fontSize * 0.14) && !prev.str.endsWith(' ') && !sp.str.startsWith(' ')) {
        prefix = ' ';
      }
    }
    runs.push(
      new TextRun({
        text: `${prefix}${sp.str}`,
        font: sp.fontFamily,
        size: Math.max(12, Math.min(96, Math.round((sp.fontSize || defaultSizePt) * 2))),
        bold: sp.bold,
        italics: sp.italic,
      })
    );
  }
  return runs;
}

function detectAlignment(
  line: TextLine,
  contentLeft: number,
  contentRight: number
): (typeof AlignmentType)[keyof typeof AlignmentType] {
  const contentWidth = Math.max(100, contentRight - contentLeft);
  const lineWidth = line.right - line.left;
  const leftOffset = line.left - contentLeft;
  const rightOffset = contentRight - line.right;

  if (lineWidth < contentWidth * 0.72) {
    if (Math.abs(leftOffset - rightOffset) <= contentWidth * 0.08 && leftOffset > contentWidth * 0.1) {
      return AlignmentType.CENTER;
    }
    if (rightOffset <= 18 && leftOffset > contentWidth * 0.35) {
      return AlignmentType.RIGHT;
    }
  }
  if (lineWidth >= contentWidth * 0.92 && leftOffset <= 16 && rightOffset <= 16) {
    return AlignmentType.JUSTIFIED;
  }
  return AlignmentType.LEFT;
}

/**
 * Reconstructs contiguous multi-column table rows into a real editable Word Table.
 */
function buildWordTable(
  rowCellsList: Array<Array<{ text: string; left: number; right: number; spans: TextSpan[] }>>,
  bodyFontSize: number,
  contentWidthPt: number
): Table {
  // Cluster X-positions across all rows into column boundaries
  const allLefts = rowCellsList.flat().map((c) => c.left).sort((a, b) => a - b);
  const colStarts: number[] = [];
  for (const x of allLefts) {
    if (colStarts.length === 0 || x - colStarts[colStarts.length - 1] > 28) {
      colStarts.push(x);
    }
  }
  const numCols = Math.max(2, Math.min(colStarts.length, 10));

  const borderSpec = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  const rows = rowCellsList.map((cells, rowIdx) => {
    const grid: Array<Array<{ text: string; left: number; right: number; spans: TextSpan[] }>> = Array.from(
      { length: numCols },
      () => []
    );
    for (const c of cells) {
      let bestCol = 0;
      let bestDist = Infinity;
      for (let k = 0; k < numCols; k++) {
        const d = Math.abs(c.left - colStarts[k]);
        if (d < bestDist) {
          bestDist = d;
          bestCol = k;
        }
      }
      grid[bestCol].push(c);
    }

    const isHeader = rowIdx === 0;
    const cellWidthTwips = Math.round(ptToTwip(contentWidthPt) / numCols);

    return new TableRow({
      tableHeader: isHeader,
      children: grid.map((bucket) => {
        const spans = bucket.flatMap((b) => b.spans);
        const runs =
          spans.length > 0
            ? buildTextRunsFromSpans(spans, bodyFontSize).map((r, idx) =>
                isHeader
                  ? new TextRun({
                      text: bucket[idx]?.text ?? '',
                      bold: true,
                      font: bucket[0]?.spans[0]?.fontFamily || 'Calibri',
                      size: Math.max(16, Math.round(bodyFontSize * 2)),
                      color: '1E293B',
                    })
                  : r
              )
            : [new TextRun({ text: '', size: Math.round(bodyFontSize * 2) })];

        // Clean header text directly so formatting is crisp
        const finalRuns = isHeader
          ? [
              new TextRun({
                text: bucket.map((b) => b.text).join(' ').trim(),
                bold: true,
                font: spans[0]?.fontFamily || 'Calibri',
                size: Math.max(16, Math.round(bodyFontSize * 2)),
                color: '0F172A',
              }),
            ]
          : runs;

        return new TableCell({
          width: { size: cellWidthTwips, type: WidthType.DXA },
          shading: isHeader ? { fill: 'EEF2FF', type: ShadingType.CLEAR, color: 'auto' } : undefined,
          borders: {
            top: borderSpec,
            bottom: borderSpec,
            left: borderSpec,
            right: borderSpec,
          },
          margins: { top: 80, bottom: 80, left: 110, right: 110 },
          children: [
            new Paragraph({
              spacing: { before: 20, after: 20 },
              children: finalRuns,
            }),
          ],
        });
      }),
    });
  });

  return new Table({
    width: { size: ptToTwip(contentWidthPt), type: WidthType.DXA },
    rows,
  });
}

function convertLinesToBlocks(
  lines: TextLine[],
  bodyFontSize: number,
  contentLeft: number,
  contentRight: number
): { blocks: Array<Paragraph | Table>; tablesFound: number } {
  const blocks: Array<Paragraph | Table> = [];
  const contentWidth = Math.max(200, contentRight - contentLeft);
  let tablesFound = 0;

  let i = 0;
  while (i < lines.length) {
    // Attempt table detection: 2+ consecutive lines with >= 2 widely separated cells
    const cellsA = splitLineIntoCells(lines[i]);
    if (cellsA.length >= 2) {
      const tableRows: Array<typeof cellsA> = [cellsA];
      let j = i + 1;
      while (j < lines.length) {
        const gapY = lines[j].top - lines[j - 1].bottom;
        const cellsB = splitLineIntoCells(lines[j]);
        if (cellsB.length >= 2 && gapY < bodyFontSize * 2.1) {
          tableRows.push(cellsB);
          j++;
        } else {
          break;
        }
      }
      if (tableRows.length >= 2) {
        blocks.push(buildWordTable(tableRows, bodyFontSize, contentWidth));
        blocks.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
        tablesFound++;
        i = j;
        continue;
      }
    }

    const line = lines[i];
    const ratio = line.avgFontSize / Math.max(8, bodyFontSize);
    const alignment = detectAlignment(line, contentLeft, contentRight);

    // Headings detection
    if (ratio >= 1.45 && line.text.length < 140) {
      blocks.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment,
          spacing: { before: 200, after: 100 },
          children: buildTextRunsFromSpans(line.spans, line.avgFontSize),
        })
      );
      i++;
      continue;
    }
    if ((ratio >= 1.2 || (line.bold && line.text.length < 85 && line.right - line.left < contentWidth * 0.8)) && line.text.length < 140) {
      blocks.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          alignment,
          spacing: { before: 150, after: 70 },
          children: buildTextRunsFromSpans(line.spans, line.avgFontSize),
        })
      );
      i++;
      continue;
    }

    // Group consecutive body lines belonging to the same paragraph
    const paraSpans: TextSpan[] = [...line.spans];
    let lastLine = line;
    let j = i + 1;
    while (j < lines.length) {
      const next = lines[j];
      const nextCells = splitLineIntoCells(next);
      if (nextCells.length >= 2) break;
      const gapY = next.top - lastLine.bottom;
      const sameSize = Math.abs(next.avgFontSize - lastLine.avgFontSize) <= 1.5;
      const isShortHeading = next.bold && next.text.length < 65;
      const lastEndedSentence = /[.!?:"']$/.test(lastLine.text) && lastLine.right - lastLine.left < contentWidth * 0.78;
      if (!sameSize || isShortHeading || gapY > bodyFontSize * 0.9 || lastEndedSentence) break;
      paraSpans.push({ ...next.spans[0], str: ' ' + next.spans[0].str, x: next.spans[0].x });
      paraSpans.push(...next.spans.slice(1));
      lastLine = next;
      j++;
    }

    const indentLeft = line.left - contentLeft > 14 && alignment === AlignmentType.LEFT ? ptToTwip(line.left - contentLeft) : undefined;
    blocks.push(
      new Paragraph({
        alignment,
        indent: indentLeft ? { left: indentLeft } : undefined,
        spacing: { after: 110, line: Math.round(bodyFontSize * 26) },
        children: buildTextRunsFromSpans(paraSpans, bodyFontSize),
      })
    );
    i = j;
  }

  return { blocks, tablesFound };
}

/**
 * Layout-aware client-side PDF to Word (.docx) converter:
 * - Preserves page dimensions & orientation
 * - Maps PDF font families, sizes, bold & italic styles
 * - Detects 2-column reading order gutters
 * - Reconstructs multi-cell aligned rows as real editable Word Tables
 * - Detects headings, paragraph alignment, indentation, headers/footers & spacing
 * - Automatically falls back to Tesseract OCR for scanned/image-based pages
 */
export async function convertPdfToWordLayoutAware(
  file: File,
  options: { enableOcrFallback?: boolean; ocrLanguage?: string } = { enableOcrFallback: true, ocrLanguage: 'eng' },
  onProgress?: (status: string, pct: number) => void
): Promise<PdfToWordResult> {
  const buf = await readFileAsArrayBuffer(file);
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  const allBlocks: Array<Paragraph | Table> = [];
  const fontsSet = new Set<string>();

  let tablesDetected = 0;
  let multiColumnPages = 0;
  let ocrPages = 0;
  let firstPageWidthPt = 595.28;
  let firstPageHeightPt = 841.89;

  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress?.(`Analyzing layout of page ${p} of ${pdf.numPages}...`, Math.round(((p - 1) / pdf.numPages) * 80) + 5);
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    if (p === 1) {
      firstPageWidthPt = vp.width;
      firstPageHeightPt = vp.height;
    }

    const textContent = await page.getTextContent();
    const styles = textContent.styles || {};

    const spans: TextSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str) continue;
      if (!item.str.trim() && item.width <= 0) continue;
      const t = item.transform;
      const fontSize = Math.max(5, Math.hypot(t[0], t[1]) || item.height || 10);
      const x = t[4];
      const y = t[5];
      const top = vp.height - y - fontSize;
      const styleInfo = styles[item.fontName] as { fontFamily?: string } | undefined;
      const mapped = mapPdfFontToWord(item.fontName, styleInfo?.fontFamily);
      fontsSet.add(mapped.family);

      spans.push({
        str: item.str,
        x,
        y,
        top,
        width: item.width || item.str.length * fontSize * 0.48,
        height: fontSize,
        fontSize,
        fontName: item.fontName,
        fontFamily: mapped.family,
        bold: mapped.bold,
        italic: mapped.italic,
      });
    }

    const totalChars = spans.reduce((s, sp) => s + sp.str.trim().length, 0);

    // Scanned/image-based page -> automatic OCR fallback into editable Word text
    if (totalChars < 15 && options.enableOcrFallback !== false) {
      onProgress?.(`Scanned page ${p} detected — running OCR...`, Math.round((p / pdf.numPages) * 85));
      const ocrVp = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(ocrVp.width);
      canvas.height = Math.ceil(ocrVp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: ocrVp, canvas }).promise;
      const imgDataUrl = canvas.toDataURL('image/png');
      const [ocrResult] = await runOcrOnImages([imgDataUrl], options.ocrLanguage || 'eng', (st, pct) =>
        onProgress?.(`OCR Page ${p}: ${st}`, pct)
      );
      ocrPages++;
      const lines = (ocrResult?.text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const ln of lines) {
        allBlocks.push(
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text: ln, size: 22, font: 'Calibri' })],
          })
        );
      }
      if (p < pdf.numPages) allBlocks.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }

    // Group spans into visual lines
    const lines = groupSpansIntoLines(spans);
    if (lines.length === 0) {
      if (p < pdf.numPages) allBlocks.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }

    // Estimate body font size using weighted mode
    const sizeCounts = new Map<number, number>();
    for (const sp of spans) {
      const bucket = Math.round(sp.fontSize * 2) / 2;
      sizeCounts.set(bucket, (sizeCounts.get(bucket) || 0) + sp.str.trim().length);
    }
    let bodyFontSize = 11;
    let bestCount = -1;
    for (const [sz, cnt] of sizeCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bodyFontSize = sz;
      }
    }

    const contentLeft = Math.min(...lines.map((l) => l.left));
    const contentRight = Math.max(...lines.map((l) => l.right));

    // Separate top header / bottom footer bands
    const headerLines = lines.filter((l) => l.top < vp.height * 0.065 && l.text.length < 100);
    const footerLines = lines.filter((l) => l.bottom > vp.height * 0.935 && l.text.length < 100);
    const bodyLines = lines.filter((l) => !headerLines.includes(l) && !footerLines.includes(l));

    for (const hl of headerLines) {
      allBlocks.push(
        new Paragraph({
          alignment: detectAlignment(hl, contentLeft, contentRight),
          spacing: { after: 100 },
          children: buildTextRunsFromSpans(hl.spans, hl.avgFontSize),
        })
      );
    }

    // Check for 2-column academic/editorial layout
    const gutterX = detectTwoColumnGutter(bodyLines, vp.width);
    if (gutterX !== null) {
      multiColumnPages++;
      // Full-width lines (titles/abstracts spanning across gutter)
      const topFullWidth = bodyLines.filter((l) => l.left < gutterX - 20 && l.right > gutterX + 20 && l.top < vp.height * 0.28);
      const colLines = bodyLines.filter((l) => !topFullWidth.includes(l));

      if (topFullWidth.length > 0) {
        const res = convertLinesToBlocks(topFullWidth, bodyFontSize, contentLeft, contentRight);
        allBlocks.push(...res.blocks);
        tablesDetected += res.tablesFound;
      }

      const leftColSpans = colLines.flatMap((l) => l.spans).filter((s) => s.x + s.width / 2 < gutterX);
      const rightColSpans = colLines.flatMap((l) => l.spans).filter((s) => s.x + s.width / 2 >= gutterX);
      const leftLines = groupSpansIntoLines(leftColSpans);
      const rightLines = groupSpansIntoLines(rightColSpans);

      // Reconstruct as a clean 2-column borderless Word layout table so side-by-side columns stay intact!
      const leftBlocks = convertLinesToBlocks(leftLines, bodyFontSize, contentLeft, gutterX - 6);
      const rightBlocks = convertLinesToBlocks(rightLines, bodyFontSize, gutterX + 6, contentRight);
      tablesDetected += leftBlocks.tablesFound + rightBlocks.tablesFound;

      const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
      const colWidthTwips = Math.round(ptToTwip(contentRight - contentLeft) / 2);

      allBlocks.push(
        new Table({
          width: { size: ptToTwip(contentRight - contentLeft), type: WidthType.DXA },
          borders: {
            top: noBorder,
            bottom: noBorder,
            left: noBorder,
            right: noBorder,
            insideHorizontal: noBorder,
            insideVertical: noBorder,
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: colWidthTwips, type: WidthType.DXA },
                  borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
                  margins: { top: 40, bottom: 40, left: 0, right: 160 },
                  children: leftBlocks.blocks.length > 0 ? leftBlocks.blocks : [new Paragraph({ children: [] })],
                }),
                new TableCell({
                  width: { size: colWidthTwips, type: WidthType.DXA },
                  borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
                  margins: { top: 40, bottom: 40, left: 160, right: 0 },
                  children: rightBlocks.blocks.length > 0 ? rightBlocks.blocks : [new Paragraph({ children: [] })],
                }),
              ],
            }),
          ],
        })
      );
    } else {
      const res = convertLinesToBlocks(bodyLines, bodyFontSize, contentLeft, contentRight);
      allBlocks.push(...res.blocks);
      tablesDetected += res.tablesFound;
    }

    for (const fl of footerLines) {
      allBlocks.push(
        new Paragraph({
          alignment: detectAlignment(fl, contentLeft, contentRight),
          spacing: { before: 120, after: 40 },
          children: buildTextRunsFromSpans(fl.spans, fl.avgFontSize),
        })
      );
    }

    if (p < pdf.numPages) {
      allBlocks.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  const pageCount = pdf.numPages;
  await closePdfProxy(pdf);

  onProgress?.('Building structured Word (.docx) document...', 94);
  const isLandscape = firstPageWidthPt > firstPageHeightPt;
  const docx = new DocxDocument({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: ptToTwip(Math.min(firstPageWidthPt, firstPageHeightPt)),
              height: ptToTwip(Math.max(firstPageWidthPt, firstPageHeightPt)),
              orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: allBlocks.length > 0 ? allBlocks : [new Paragraph({ children: [new TextRun('No text found in document.')] })],
      },
    ],
  });

  const blob = await Packer.toBlob(docx);
  return {
    blob,
    pageCount,
    tablesDetected,
    multiColumnPages,
    ocrPages,
    fontsDetected: Array.from(fontsSet),
  };
}
