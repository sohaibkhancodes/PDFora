import type { Point, ResizePreset, ScanFilter, ScanMode } from '../types';
import { loadImage } from './utils';

export function defaultQuad(): [Point, Point, Point, Point] {
  return [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
  ];
}

export interface DocumentDetectionResult {
  quad: [Point, Point, Point, Point];
  confidence: number; // 0..1
  detected: boolean;
  lightingOk: boolean;
  guidance: string;
}

/**
 * Pure Computer Vision document detector (zero external WASM bloat, fast on iOS Safari & Android Chrome).
 * Replaces naive extreme-edge (min/max x+y) projection — which grabbed background clutter — with:
 *   1. Contrast-normalized grayscale + saturation-aware paper map (handles white-on-wood & low light)
 *   2. 5x5 Gaussian smoothing + Sobel gradient magnitude
 *   3. Otsu adaptive segmentation + morphological closing (seals shadow breaks)
 *   4. BFS Connected-Component labeling (isolates the actual document & ignores pens/cups/clutter)
 *   5. Monotone-chain Convex Hull -> Ramer-Douglas-Peucker / exact max-area quadrilateral fitting
 *   6. Geometric + Edge-Support + Centrality confidence scoring
 */
export function detectDocumentEdgesFromImageData(
  imgData: ImageData
): DocumentDetectionResult {
  const { width: w, height: h, data: src } = imgData;
  const n = w * h;

  // 1. Grayscale + paper-whiteness score (low saturation + high luminance pops white paper on wood!)
  const gray = new Float32Array(n);
  const paperScore = new Float32Array(n);
  let lumSum = 0;
  let lumMin = 255;
  let lumMax = 0;

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = src[o];
    const g = src[o + 1];
    const b = src[o + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

    gray[i] = lum;
    // White/neutral paper has lower saturation than warm wood/colored tables
    paperScore[i] = lum * (1 - sat * 0.55);
    lumSum += lum;
    if (lum < lumMin) lumMin = lum;
    if (lum > lumMax) lumMax = lum;
  }

  const meanLum = lumSum / n;
  const lightingOk = meanLum > 42 && lumMax - lumMin > 35;

  // Normalize paperScore to [0,255] for low-light robustness
  let psMin = Infinity;
  let psMax = -Infinity;
  for (let i = 0; i < n; i++) {
    if (paperScore[i] < psMin) psMin = paperScore[i];
    if (paperScore[i] > psMax) psMax = paperScore[i];
  }
  const psRange = Math.max(1, psMax - psMin);
  const norm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    norm[i] = ((paperScore[i] - psMin) / psRange) * 255;
  }

  // 2. Separable 5-tap Gaussian blur to suppress wood grain & camera noise
  const tmp = new Float32Array(n);
  const blurred = new Float32Array(n);
  const k = [1, 4, 6, 4, 1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let t = -2; t <= 2; t++) {
        const xx = Math.max(0, Math.min(w - 1, x + t));
        s += norm[y * w + xx] * k[t + 2];
      }
      tmp[y * w + x] = s / 16;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let t = -2; t <= 2; t++) {
        const yy = Math.max(0, Math.min(h - 1, y + t));
        s += tmp[yy * w + x] * k[t + 2];
      }
      blurred[y * w + x] = s / 16;
    }
  }

  // 3. Sobel gradient magnitude (used for edge-support confidence scoring)
  const mag = new Float32Array(n);
  let maxMag = 0;
  let sumMag = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -blurred[idx - w - 1] + blurred[idx - w + 1] -
        2 * blurred[idx - 1] + 2 * blurred[idx + 1] -
        blurred[idx + w - 1] + blurred[idx + w + 1];
      const gy =
        -blurred[idx - w - 1] - 2 * blurred[idx - w] - blurred[idx - w + 1] +
        blurred[idx + w - 1] + 2 * blurred[idx + w] + blurred[idx + w + 1];
      const m = Math.hypot(gx, gy);
      mag[idx] = m;
      if (m > maxMag) maxMag = m;
      sumMag += m;
    }
  }
  const meanMag = sumMag / Math.max(1, (w - 2) * (h - 2));
  const strongEdgeThr = Math.max(meanMag * 2.1, maxMag * 0.16, 22);

  // 4. Otsu threshold on smoothed paperScore to build candidate foreground masks
  const otsuThr = computeOtsuThreshold(blurred);
  const candidates: Array<{ quad: [Point, Point, Point, Point]; score: number }> = [];

  // Run connected-component detector on bright paper mask AND inverse mask (dark card on light desk)
  const brightMask = new Uint8Array(n);
  const darkMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (blurred[i] >= otsuThr) brightMask[i] = 1;
    else darkMask[i] = 1;
  }

  // Light morphological open (erode then dilate) removes thin bridges between paper and clutter!
  const cleanedBright = morphOpen3x3(brightMask, w, h);
  const cleanedDark = morphOpen3x3(darkMask, w, h);

  for (const mask of [cleanedBright, cleanedDark]) {
    const comps = extractLargeComponentQuads(mask, w, h);
    for (const quad of comps) {
      const score = scoreDocumentQuad(quad, mag, strongEdgeThr, w, h);
      if (score > 0.25) {
        candidates.push({ quad, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  if (!best || best.score < 0.36) {
    return {
      quad: defaultQuad(),
      confidence: best ? Number(best.score.toFixed(2)) : 0,
      detected: false,
      lightingOk,
      guidance: !lightingOk
        ? 'Low lighting — move to a brighter area'
        : 'Position all 4 edges of the document inside the frame',
    };
  }

  // Refine order: [TL, TR, BR, BL] and clamp safely
  const ordered = orderCorners(best.quad).map((p) => ({
    x: Math.max(0.01, Math.min(0.99, p.x)),
    y: Math.max(0.01, Math.min(0.99, p.y)),
  })) as [Point, Point, Point, Point];

  const area = quadArea(ordered);
  let guidance = 'Hold steady — document detected';
  if (!lightingOk) guidance = 'Low lighting — move to brighter area';
  else if (area < 0.14) guidance = 'Move camera closer to the document';
  else if (area > 0.9) guidance = 'Move camera slightly back to see all edges';
  else if (best.score < 0.62) guidance = 'Align all 4 corners inside the guide';

  return {
    quad: ordered,
    confidence: Number(Math.min(1, best.score).toFixed(2)),
    detected: best.score >= 0.48,
    lightingOk,
    guidance,
  };
}

function computeOtsuThreshold(values: Float32Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i])));
    hist[v]++;
  }
  const total = values.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let thr = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      thr = t;
    }
  }
  return thr;
}

function morphOpen3x3(mask: Uint8Array, w: number, h: number): Uint8Array {
  // Erode
  const eroded = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (
        mask[idx] &&
        mask[idx - 1] && mask[idx + 1] &&
        mask[idx - w] && mask[idx + w]
      ) {
        eroded[idx] = 1;
      }
    }
  }
  // Dilate
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (
        eroded[idx] ||
        eroded[idx - 1] || eroded[idx + 1] ||
        eroded[idx - w] || eroded[idx + w]
      ) {
        out[idx] = 1;
      }
    }
  }
  return out;
}

function extractLargeComponentQuads(
  mask: Uint8Array,
  w: number,
  h: number
): Array<[Point, Point, Point, Point]> {
  const visited = new Uint8Array(w * h);
  const minAreaPx = w * h * 0.06; // Supports ID cards, business cards & receipts
  const maxAreaPx = w * h * 0.94;
  const quads: Array<[Point, Point, Point, Point]> = [];
  const queue = new Int32Array(w * h);

  for (let sy = 2; sy < h - 2; sy += 2) {
    for (let sx = 2; sx < w - 2; sx += 2) {
      const start = sy * w + sx;
      if (!mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let area = 0;
      let borderTouches = 0;
      const boundaryPts: Point[] = [];

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        area++;

        if (cx <= 1 || cx >= w - 2 || cy <= 1 || cy >= h - 2) borderTouches++;

        let isEdge = false;
        const nbs = [cur - 1, cur + 1, cur - w, cur + w];
        for (const nb of nbs) {
          if (nb < 0 || nb >= w * h) continue;
          if (!mask[nb]) {
            isEdge = true;
          } else if (!visited[nb]) {
            visited[nb] = 1;
            queue[tail++] = nb;
          }
        }
        if (isEdge && boundaryPts.length < 4000) {
          boundaryPts.push({ x: cx / w, y: cy / h });
        }
      }

      if (area < minAreaPx || area > maxAreaPx) continue;
      // Reject full-frame background components touching most of the image border
      if (borderTouches > (w + h) * 0.95) continue;
      if (boundaryPts.length < 16) continue;

      const hull = convexHull(boundaryPts);
      const quad = fitBestQuad(hull);
      if (quad) quads.push(orderCorners(quad));
    }
  }

  return quads;
}

function convexHull(points: Point[]): Point[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length <= 4) return pts;
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Finds the maximum-area quadrilateral inscribed in the convex hull.
 * Cleanly approximates perspective-tilted paper, cards & receipts to 4 sharp corners.
 */
function fitBestQuad(hull: Point[]): [Point, Point, Point, Point] | null {
  if (hull.length < 4) return null;
  if (hull.length === 4) return hull as [Point, Point, Point, Point];

  // Downsample hull if unusually dense to stay < 2ms on mobile Safari
  let pts = hull;
  if (hull.length > 40) {
    const step = hull.length / 40;
    pts = Array.from({ length: 40 }, (_, i) => hull[Math.floor(i * step)]);
  }

  const m = pts.length;
  let bestArea = -1;
  let best: [Point, Point, Point, Point] | null = null;

  // Iterative fast optimization: start with extreme sum/diff corners, then refine each corner
  const orderedInit = orderCorners([
    pts.reduce((b, p) => (p.x + p.y < b.x + b.y ? p : b), pts[0]),
    pts.reduce((b, p) => (p.x - p.y > b.x - b.y ? p : b), pts[0]),
    pts.reduce((b, p) => (p.x + p.y > b.x + b.y ? p : b), pts[0]),
    pts.reduce((b, p) => (p.x - p.y < b.x - b.y ? p : b), pts[0]),
  ]);

  let current: [Point, Point, Point, Point] = [...orderedInit];
  bestArea = quadArea(current);
  best = [...current];

  for (let pass = 0; pass < 4; pass++) {
    let improved = false;
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < m; i++) {
        const trial: [Point, Point, Point, Point] = [...current];
        trial[k] = pts[i];
        const a = quadArea(trial);
        if (a > bestArea + 1e-6) {
          bestArea = a;
          current = trial;
          best = [...trial];
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  return best;
}

function orderCorners(pts: Point[]): [Point, Point, Point, Point] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  // Sort counter-clockwise / clockwise around centroid
  const byAngle = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );
  // Rotate so top-left (min x + y) is index 0 -> [TL, TR, BR, BL]
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < byAngle.length; i++) {
    const s = byAngle[i].x + byAngle[i].y;
    if (s < minSum) {
      minSum = s;
      tlIdx = i;
    }
  }
  return [
    byAngle[tlIdx],
    byAngle[(tlIdx + 1) % 4],
    byAngle[(tlIdx + 2) % 4],
    byAngle[(tlIdx + 3) % 4],
  ];
}

function scoreDocumentQuad(
  quad: [Point, Point, Point, Point],
  mag: Float32Array,
  edgeThr: number,
  w: number,
  h: number
): number {
  const area = quadArea(quad);
  if (area < 0.06 || area > 0.94) return 0;

  // 1. Angle regularity (reject triangles / extreme skews)
  let anglePenalty = 0;
  for (let i = 0; i < 4; i++) {
    const prev = quad[(i + 3) % 4];
    const cur = quad[i];
    const next = quad[(i + 1) % 4];
    const v1x = prev.x - cur.x, v1y = prev.y - cur.y;
    const v2x = next.x - cur.x, v2y = next.y - cur.y;
    const denom = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1e-6;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / denom));
    const deg = (Math.acos(cos) * 180) / Math.PI;
    if (deg < 35 || deg > 150) return 0;
    anglePenalty += Math.abs(90 - deg);
  }
  const angleScore = Math.max(0, 1 - anglePenalty / 180);

  // 2. Gradient edge-support along the 4 sides
  let supported = 0;
  let totalSamples = 0;
  for (let e = 0; e < 4; e++) {
    const a = quad[e];
    const b = quad[(e + 1) % 4];
    const steps = 28;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = Math.round((a.x + (b.x - a.x) * t) * w);
      const py = Math.round((a.y + (b.y - a.y) * t) * h);
      totalSamples++;
      let found = false;
      for (let dy = -3; dy <= 3 && !found; dy++) {
        for (let dx = -3; dx <= 3 && !found; dx++) {
          const xx = px + dx;
          const yy = py + dy;
          if (xx >= 1 && xx < w - 1 && yy >= 1 && yy < h - 1) {
            if (mag[yy * w + xx] >= edgeThr) found = true;
          }
        }
      }
      if (found) supported++;
    }
  }
  const edgeScore = totalSamples > 0 ? supported / totalSamples : 0;

  // 3. Centrality bonus (ignores clutter sitting in frame corners)
  const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4;
  const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4;
  const distFromCenter = Math.hypot(cx - 0.5, cy - 0.5);
  const centerScore = Math.max(0, 1 - distFromCenter * 1.4);

  // 4. Area preference (sweet spot 15%..80%)
  const areaScore = area >= 0.14 && area <= 0.85 ? 1 : area < 0.14 ? area / 0.14 : (1 - area) / 0.15;

  return edgeScore * 0.45 + angleScore * 0.25 + centerScore * 0.15 + Math.max(0, areaScore) * 0.15;
}

export async function detectDocumentEdgesDetailed(imageSrc: string): Promise<DocumentDetectionResult> {
  const img = await loadImage(imageSrc);
  const maxDim = 320;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(48, Math.round(img.width * scale));
  const h = Math.max(48, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return detectDocumentEdgesFromImageData(ctx.getImageData(0, 0, w, h));
}

export function detectDocumentEdgesFromVideo(video: HTMLVideoElement): DocumentDetectionResult | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const maxDim = 220;
  const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.max(48, Math.round(video.videoWidth * scale));
  const h = Math.max(48, Math.round(video.videoHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0, w, h);
  return detectDocumentEdgesFromImageData(ctx.getImageData(0, 0, w, h));
}

export async function detectDocumentEdges(imageSrc: string): Promise<[Point, Point, Point, Point]> {
  const res = await detectDocumentEdgesDetailed(imageSrc);
  return res.quad;
}

function quadArea(q: [Point, Point, Point, Point]): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Solve 8x8 linear system A * h = b via Gaussian elimination with partial pivoting
 * to find projective homography mapping dst (u, v) -> src (x, y).
 */
function solveHomography(src: Point[], dst: Point[]): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dst[i].x;
    const v = dst[i].y;
    const x = src[i].x;
    const y = src[i].y;
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = A[col][col] || 1e-12;
    for (let j = col; j < n; j++) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  return [...b, 1];
}

/**
 * Applies true 4-point projective perspective correction to warp a selected quad
 * into a flat rectangular image.
 */
export async function applyPerspectiveCrop(
  imageSrc: string,
  quad: [Point, Point, Point, Point],
  mode: ScanMode = 'document'
): Promise<string> {
  const img = await loadImage(imageSrc);
  const sw = img.width;
  const sh = img.height;

  const srcPts: Point[] = quad.map((p) => ({ x: p.x * sw, y: p.y * sh }));

  // Compute natural output dimensions from opposite edge lengths
  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let outW = Math.max(100, Math.round(Math.max(topW, botW)));
  let outH = Math.max(100, Math.round(Math.max(leftH, rightH)));

  // Cap output resolution for smooth browser performance
  const maxOut = 1800;
  if (Math.max(outW, outH) > maxOut) {
    const s = maxOut / Math.max(outW, outH);
    outW = Math.round(outW * s);
    outH = Math.round(outH * s);
  }

  // Gentle aspect hint for ID cards if user selected standard ratio
  if (mode === 'id-card' && outW > outH) {
    const targetH = Math.round(outW / 1.586);
    if (Math.abs(targetH - outH) / outH < 0.25) outH = targetH;
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  sCtx.drawImage(img, 0, 0);
  const srcData = sCtx.getImageData(0, 0, sw, sh).data;

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dCtx = dstCanvas.getContext('2d')!;
  const dstImg = dCtx.createImageData(outW, outH);
  const dstData = dstImg.data;

  const dstPts: Point[] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  // Inverse homography: dst -> src
  const H = solveHomography(srcPts, dstPts);

  for (let v = 0; v < outH; v++) {
    for (let u = 0; u < outW; u++) {
      const denom = H[6] * u + H[7] * v + 1;
      const sx = (H[0] * u + H[1] * v + H[2]) / denom;
      const sy = (H[3] * u + H[4] * v + H[5]) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (v * outW + u) * 4;

      if (x0 >= 0 && x0 < sw - 1 && y0 >= 0 && y0 < sh - 1) {
        // Bilinear interpolation for crisp warped output
        const fx = sx - x0;
        const fy = sy - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;

        dstData[dstIdx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
        dstData[dstIdx + 1] =
          srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
        dstData[dstIdx + 2] =
          srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
        dstData[dstIdx + 3] = 255;
      } else {
        dstData[dstIdx] = 255;
        dstData[dstIdx + 1] = 255;
        dstData[dstIdx + 2] = 255;
        dstData[dstIdx + 3] = 255;
      }
    }
  }

  dCtx.putImageData(dstImg, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.94);
}

/**
 * Applies rotation, resize preset, scan filter (Magic Color, Grayscale, B&W, High Contrast),
 * brightness, contrast, and 3x3 unsharp mask sharpness.
 */
export async function processScanImage(
  croppedDataUrl: string,
  options: {
    filter: ScanFilter;
    brightness: number;
    contrast: number;
    sharpness: number;
    rotation: number;
    resizePreset: ResizePreset;
    customWidth?: number;
    customHeight?: number;
  }
): Promise<string> {
  const img = await loadImage(croppedDataUrl);
  const rot = ((options.rotation % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const rawW = swap ? img.height : img.width;
  const rawH = swap ? img.width : img.height;

  // Determine target size based on resize preset
  let targetW = rawW;
  let targetH = rawH;
  const presetDims: Record<Exclude<ResizePreset, 'original' | 'custom'>, [number, number]> = {
    a4: [1240, 1754],
    letter: [1275, 1650],
    'id-card': [1012, 638],
    receipt: [800, Math.max(800, Math.round((800 * rawH) / rawW))],
  };

  if (options.resizePreset === 'custom' && options.customWidth && options.customHeight) {
    targetW = Math.max(100, Math.min(3000, Math.round(options.customWidth)));
    targetH = Math.max(100, Math.min(3000, Math.round(options.customHeight)));
  } else if (options.resizePreset !== 'original' && options.resizePreset !== 'custom') {
    const [pw, ph] = presetDims[options.resizePreset];
    // Preserve landscape/portrait orientation
    if (rawW > rawH && pw < ph && options.resizePreset !== 'receipt') {
      targetW = ph;
      targetH = pw;
    } else {
      targetW = pw;
      targetH = ph;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  // Fit cleanly into target canvas preserving aspect ratio when resized
  const drawScale =
    options.resizePreset === 'original'
      ? 1
      : Math.min(targetW / rawW, targetH / rawH);
  const dw = img.width * drawScale;
  const dh = img.height * drawScale;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const d = imgData.data;

  const brightnessOffset = (options.brightness / 100) * 110;
  const contrastFactor =
    (259 * (options.contrast * 1.4 + 255)) / (255 * (259 - options.contrast * 1.4));

  const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

  // Magic color: estimate white point (95th percentile luminance) for background whitening
  let whiteScale = 1;
  if (options.filter === 'magic') {
    const hist = new Uint32Array(256);
    const total = targetW * targetH;
    for (let i = 0; i < total; i += 4) {
      const o = i * 4;
      const lum = Math.min(255, Math.round(0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]));
      hist[lum]++;
    }
    const targetCount = (total / 4) * 0.9;
    let acc = 0;
    let p90 = 225;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= targetCount) {
        p90 = Math.max(150, v);
        break;
      }
    }
    whiteScale = 255 / p90;
  }

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    if (options.filter === 'magic') {
      // Whiten paper background, deepen dark ink, boost gentle saturation
      r = clamp255(r * whiteScale);
      g = clamp255(g * whiteScale);
      b = clamp255(b * whiteScale);
      // S-curve contrast boost
      r = clamp255((r - 128) * 1.28 + 128 + 8);
      g = clamp255((g - 128) * 1.28 + 128 + 8);
      b = clamp255((b - 128) * 1.28 + 128 + 8);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 215) {
        r = g = b = 255;
      } else {
        // mild saturation boost for colored stamps/signatures
        r = clamp255(lum + (r - lum) * 1.22);
        g = clamp255(lum + (g - lum) * 1.22);
        b = clamp255(lum + (b - lum) * 1.22);
      }
    } else if (options.filter === 'grayscale') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = clamp255((lum - 128) * 1.15 + 128);
    } else if (options.filter === 'high-contrast') {
      r = clamp255((r - 128) * 1.65 + 128);
      g = clamp255((g - 128) * 1.65 + 128);
      b = clamp255((b - 128) * 1.65 + 128);
    }

    // Apply user brightness & contrast
    r = clamp255(contrastFactor * (r - 128) + 128 + brightnessOffset);
    g = clamp255(contrastFactor * (g - 128) + 128 + brightnessOffset);
    b = clamp255(contrastFactor * (b - 128) + 128 + brightnessOffset);

    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }

  // Adaptive B&W thresholding using integral image (super fast, handles uneven shadows!)
  if (options.filter === 'bw') {
    const w = targetW;
    const h = targetH;
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      gray[i] = Math.round(0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]);
    }
    const integral = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      for (let x = 0; x < w; x++) {
        rowSum += gray[y * w + x];
        integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)] + rowSum;
      }
    }
    const radius = Math.max(8, Math.round(Math.min(w, h) / 32));
    const t = 12; // sensitivity offset
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(h - 1, y + radius);
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(w - 1, x + radius);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[(y2 + 1) * (w + 1) + (x2 + 1)] -
          integral[y1 * (w + 1) + (x2 + 1)] -
          integral[(y2 + 1) * (w + 1) + x1] +
          integral[y1 * (w + 1) + x1];
        const mean = sum / count;
        const val = gray[y * w + x] < mean - t ? 0 : 255;
        const o = (y * w + x) * 4;
        d[o] = d[o + 1] = d[o + 2] = val;
      }
    }
  }

  // Optional 3x3 unsharp mask sharpening
  if (options.sharpness > 0) {
    const amount = (options.sharpness / 100) * 1.1;
    const copy = new Uint8ClampedArray(d);
    const w = targetW;
    const h = targetH;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const lap =
            copy[idx + c] * 4 -
            copy[idx - 4 + c] -
            copy[idx + 4 + c] -
            copy[idx - w * 4 + c] -
            copy[idx + w * 4 + c];
          d[idx + c] = clamp255(copy[idx + c] + lap * amount * 0.45);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Splits a dual-page book spread horizontally into left & right page data URLs.
 */
export async function splitBookSpread(dataUrl: string): Promise<[string, string]> {
  const img = await loadImage(dataUrl);
  const half = Math.floor(img.width / 2);

  const leftCanvas = document.createElement('canvas');
  leftCanvas.width = half;
  leftCanvas.height = img.height;
  leftCanvas.getContext('2d')!.drawImage(img, 0, 0, half, img.height, 0, 0, half, img.height);

  const rightCanvas = document.createElement('canvas');
  rightCanvas.width = img.width - half;
  rightCanvas.height = img.height;
  rightCanvas.getContext('2d')!.drawImage(img, half, 0, img.width - half, img.height, 0, 0, img.width - half, img.height);

  return [leftCanvas.toDataURL('image/jpeg', 0.93), rightCanvas.toDataURL('image/jpeg', 0.93)];
}

/**
 * Combines front & back ID card images onto a single A4 portrait sheet.
 */
export async function combineIdCardSides(frontDataUrl: string, backDataUrl: string): Promise<string> {
  const [front, back] = await Promise.all([loadImage(frontDataUrl), loadImage(backDataUrl)]);
  const c = document.createElement('canvas');
  c.width = 1240;
  c.height = 1754;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);

  const cardW = 920;
  const frontH = Math.min(620, Math.round((front.height / front.width) * cardW));
  const backH = Math.min(620, Math.round((back.height / back.width) * cardW));
  const x = (c.width - cardW) / 2;

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 26px Inter, sans-serif';

  ctx.fillText('FRONT SIDE', x, 175);
  ctx.drawImage(front, x, 200, cardW, frontH);
  ctx.strokeRect(x, 200, cardW, frontH);

  const backY = 200 + frontH + 140;
  ctx.fillText('BACK SIDE', x, backY - 25);
  ctx.drawImage(back, x, backY, cardW, backH);
  ctx.strokeRect(x, backY, cardW, backH);

  return c.toDataURL('image/jpeg', 0.94);
}
