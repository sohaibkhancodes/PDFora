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

/**
 * Automatic document edge / corner detection using grayscale -> box blur ->
 * Sobel gradient magnitude -> threshold -> extreme corner projection (x+y / y-x).
 * Runs quickly on a downscaled copy so it works smoothly on live video or large photos.
 */
export async function detectDocumentEdges(imageSrc: string): Promise<[Point, Point, Point, Point]> {
  const img = await loadImage(imageSrc);
  const maxDim = 420;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(40, Math.round(img.width * scale));
  const h = Math.max(40, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);

  const src = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    gray[i] = 0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2];
  }

  // Light 3x3 box blur to suppress noise
  const blurred = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let sum = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          sum += gray[(y + ky) * w + (x + kx)];
        }
      }
      blurred[y * w + x] = sum / 9;
    }
  }

  // Sobel gradient magnitude
  const mag = new Float32Array(w * h);
  let maxMag = 0;
  let sumMag = 0;
  let countMag = 0;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const idx = y * w + x;
      const gx =
        -blurred[idx - w - 1] +
        blurred[idx - w + 1] -
        2 * blurred[idx - 1] +
        2 * blurred[idx + 1] -
        blurred[idx + w - 1] +
        blurred[idx + w + 1];
      const gy =
        -blurred[idx - w - 1] -
        2 * blurred[idx - w] -
        blurred[idx - w + 1] +
        blurred[idx + w - 1] +
        2 * blurred[idx + w] +
        blurred[idx + w + 1];
      const m = Math.hypot(gx, gy);
      mag[idx] = m;
      if (m > maxMag) maxMag = m;
      sumMag += m;
      countMag++;
    }
  }

  const meanMag = countMag > 0 ? sumMag / countMag : 0;
  const threshold = Math.max(meanMag * 2.4, maxMag * 0.22, 28);

  // Collect strong edge points excluding outer 2% border
  const marginX = Math.floor(w * 0.02);
  const marginY = Math.floor(h * 0.02);

  let tl: Point = { x: 0.06, y: 0.06 };
  let tr: Point = { x: 0.94, y: 0.06 };
  let br: Point = { x: 0.94, y: 0.94 };
  let bl: Point = { x: 0.06, y: 0.94 };

  // Find candidate edge pixels by extreme corner sums/diffs
  let minSum = Infinity;
  let maxSum = -Infinity;
  let minDiff = Infinity; // x - y (bottom-left has min x-y)
  let maxDiff = -Infinity; // x - y (top-right has max x-y)
  let strongCount = 0;

  // Also track bounding box of strong edges for sanity check
  let minX = w, maxX = 0, minY = h, maxY = 0;

  for (let y = marginY; y < h - marginY; y++) {
    for (let x = marginX; x < w - marginX; x++) {
      if (mag[y * w + x] >= threshold) {
        strongCount++;
        const nx = x / w;
        const ny = y / h;
        const s = nx + ny;
        const d = nx - ny;
        if (s < minSum) {
          minSum = s;
          tl = { x: nx, y: ny };
        }
        if (s > maxSum) {
          maxSum = s;
          br = { x: nx, y: ny };
        }
        if (d > maxDiff) {
          maxDiff = d;
          tr = { x: nx, y: ny };
        }
        if (d < minDiff) {
          minDiff = d;
          bl = { x: nx, y: ny };
        }
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fallback if image is mostly blank or edges don't form a reasonable document quad
  const area = quadArea([tl, tr, br, bl]);
  if (strongCount < 40 || area < 0.12 || area > 0.97) {
    // Try bright-paper region detection (good for white paper on dark desk)
    const brightQuad = detectBrightPaperQuad(src, w, h);
    if (brightQuad) return brightQuad;
    return defaultQuad();
  }

  // Pull corners slightly inward? No, keep exact detected edges clamped to [0.01, 0.99]
  const clamp = (p: Point): Point => ({
    x: Math.max(0.01, Math.min(0.99, p.x)),
    y: Math.max(0.01, Math.min(0.99, p.y)),
  });

  return [clamp(tl), clamp(tr), clamp(br), clamp(bl)];
}

function detectBrightPaperQuad(src: Uint8ClampedArray, w: number, h: number): [Point, Point, Point, Point] | null {
  let sumLum = 0;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    sumLum += 0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2];
  }
  const avgLum = sumLum / (w * h);
  const thr = Math.min(220, avgLum + 22);

  let minSum = Infinity, maxSum = -Infinity, minDiff = Infinity, maxDiff = -Infinity;
  let tl: Point = { x: 0.06, y: 0.06 };
  let tr: Point = { x: 0.94, y: 0.06 };
  let br: Point = { x: 0.94, y: 0.94 };
  let bl: Point = { x: 0.06, y: 0.94 };
  let count = 0;

  for (let y = 2; y < h - 2; y += 2) {
    for (let x = 2; x < w - 2; x += 2) {
      const o = (y * w + x) * 4;
      const lum = 0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2];
      if (lum >= thr) {
        count++;
        const nx = x / w;
        const ny = y / h;
        const s = nx + ny;
        const d = nx - ny;
        if (s < minSum) { minSum = s; tl = { x: nx, y: ny }; }
        if (s > maxSum) { maxSum = s; br = { x: nx, y: ny }; }
        if (d > maxDiff) { maxDiff = d; tr = { x: nx, y: ny }; }
        if (d < minDiff) { minDiff = d; bl = { x: nx, y: ny }; }
      }
    }
  }
  const area = quadArea([tl, tr, br, bl]);
  if (count < 50 || area < 0.15 || area > 0.96) return null;
  return [tl, tr, br, bl];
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
