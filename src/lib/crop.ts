/**
 * Finds a receipt in a photo and flattens it, without any external library.
 *
 * Detection: the photo is shrunk, thresholded (Otsu) so the bright paper separates from the darker table,
 * and the largest bright blob is taken as the receipt. Its convex hull gives a minimum-area rectangle
 * (for the tilt), and the hull points closest to that rectangle's corners become the four receipt corners,
 * so mild perspective is captured too. Warping maps those corners back onto a flat rectangle.
 */

export type Point = { x: number; y: number };
/** Corners in clockwise order — top-left, top-right, bottom-right, bottom-left — normalized to 0..1. */
export type Quad = [Point, Point, Point, Point];

const DETECT_SIZE = 480;
/** Cap on the raster used for warping; enough detail for a 2000px output without exhausting phone memory. */
const WARP_SOURCE_MAX = 3000;

export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function detectReceipt(source: CanvasImageSource, width: number, height: number): Quad | null {
  const scale = Math.min(1, DETECT_SIZE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const ctx = makeCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
  const smooth = boxBlur(gray, w, h);
  const threshold = otsu(smooth);
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = smooth[i] > threshold ? 1 : 0;

  const blob = largestComponent(mask, w, h);
  if (!blob) return null;
  // On a white page the "receipt" blob is the page itself; only crop when paper and background differ clearly.
  if (contrast(smooth, mask) < MIN_CONTRAST) return null;
  const ratio = blob.area / (w * h);
  if (ratio < 0.04) return null; // nothing receipt-sized
  if (ratio > 0.85 && blob.touchesAllEdges) return null; // receipt already fills the frame

  const hull = convexHull(blob.edgePoints);
  if (hull.length < 4) return null;
  const quad = fitQuad(hull);
  if (!quad) return null;
  // A receipt is close to a quadrilateral; a much bigger hull means we grabbed something irregular.
  if (polygonArea(quad) < 0.8 * polygonArea(hull)) return null;

  return quad.map((p) => ({ x: clamp01(p.x / w), y: clamp01(p.y / h) })) as Quad;
}

/** Perspective-corrects the quad region of `source` into a flat image no larger than `maxSide`. */
export function warpQuad(
  source: CanvasImageSource,
  width: number,
  height: number,
  quad: Quad,
  maxSide: number,
): HTMLCanvasElement {
  const s = Math.min(1, WARP_SOURCE_MAX / Math.max(width, height));
  const sw = Math.max(1, Math.round(width * s));
  const sh = Math.max(1, Math.round(height * s));
  const sctx = makeCanvas(sw, sh).getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(source, 0, 0, sw, sh);
  const src = sctx.getImageData(0, 0, sw, sh).data;

  const [tl, tr, br, bl] = quad.map((p) => ({ x: p.x * sw, y: p.y * sh }));
  let outW = Math.max(dist(tl, tr), dist(bl, br));
  let outH = Math.max(dist(tl, bl), dist(tr, br));
  const k = Math.min(1, maxSide / Math.max(outW, outH));
  outW = Math.max(1, Math.round(outW * k));
  outH = Math.max(1, Math.round(outH * k));

  // Maps output pixel → source pixel.
  const H = homography(
    [
      { x: 0, y: 0 },
      { x: outW, y: 0 },
      { x: outW, y: outH },
      { x: 0, y: outH },
    ],
    [tl, tr, br, bl],
  );

  const out = makeCanvas(outW, outH);
  const octx = out.getContext("2d")!;
  const img = octx.createImageData(outW, outH);
  const dst = img.data;
  for (let y = 0; y < outH; y++) {
    const yc = y + 0.5;
    for (let x = 0; x < outW; x++) {
      const xc = x + 0.5;
      const d = H[6] * xc + H[7] * yc + 1;
      const fx = (H[0] * xc + H[1] * yc + H[2]) / d - 0.5;
      const fy = (H[3] * xc + H[4] * yc + H[5]) / d - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const ax = Math.max(0, Math.min(1, fx - x0));
      const ay = Math.max(0, Math.min(1, fy - y0));
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = (y * outW + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src[i00 + c] + (src[i10 + c] - src[i00 + c]) * ax;
        const bottom = src[i01 + c] + (src[i11 + c] - src[i01 + c]) * ax;
        dst[o + c] = top + (bottom - top) * ay;
      }
      dst[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/**
 * Turns the AI's receipt corners (0–1000, TL TR BR BL) into a crop quad, padded slightly so edge text is
 * never cut. Returns null when the corners are unusable or would barely crop anything.
 */
export function quadFromCorners(corners: { x: number; y: number }[] | undefined): Quad | null {
  if (!corners || corners.length !== 4) return null;
  const pts = corners.map((c) => ({ x: clamp01(c.x / 1000), y: clamp01(c.y / 1000) }));
  const area = polygonArea(pts);
  if (area < 0.03 || !isConvexClockwise(pts)) return null;
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  const padded = pts.map((p) => ({ x: clamp01(cx + (p.x - cx) * CORNER_PAD), y: clamp01(cy + (p.y - cy) * CORNER_PAD) }));
  if (polygonArea(padded) > 0.95) return null; // the receipt already fills the photo
  return padded as Quad;
}

/** Grows the AI's quad by 3% around its center. */
const CORNER_PAD = 1.03;

function isConvexClockwise(pts: Point[]): boolean {
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    // Screen coordinates (y down): clockwise turns have a positive cross product.
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return false;
  }
  return true;
}

// ---------- detection helpers ----------

/** Mean brightness of the bright side minus the dark side. */
function contrast(gray: Uint8Array, mask: Uint8Array): number {
  let inSum = 0;
  let inN = 0;
  let outSum = 0;
  let outN = 0;
  for (let i = 0; i < gray.length; i++) {
    if (mask[i]) {
      inSum += gray[i];
      inN++;
    } else {
      outSum += gray[i];
      outN++;
    }
  }
  return inN && outN ? inSum / inN - outSum / outN : 0;
}

const MIN_CONTRAST = 70;

function boxBlur(src: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          sum += src[yy * w + xx];
          n++;
        }
      }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

function otsu(gray: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of gray) hist[v]++;
  const total = gray.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

type Blob4 = { area: number; edgePoints: Point[]; touchesAllEdges: boolean };

/** Largest 4-connected blob of 1s, reduced to its left/right outline points per row (enough for a hull). */
function largestComponent(mask: Uint8Array, w: number, h: number): Blob4 | null {
  const labels = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  let next = 0;
  let bestLabel = 0;
  let bestArea = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const label = ++next;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start] = label;
    while (head < tail) {
      const i = queue[head++];
      const x = i % w;
      const neighbors = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const n of neighbors) {
        if (n < 0 || n >= mask.length || !mask[n] || labels[n]) continue;
        labels[n] = label;
        queue[tail++] = n;
      }
    }
    if (tail > bestArea) {
      bestArea = tail;
      bestLabel = label;
    }
  }
  if (!bestLabel) return null;

  const edgePoints: Point[] = [];
  let top = false;
  let bottom = false;
  let left = false;
  let right = false;
  for (let y = 0; y < h; y++) {
    let minX = -1;
    let maxX = -1;
    for (let x = 0; x < w; x++) {
      if (labels[y * w + x] !== bestLabel) continue;
      if (minX < 0) minX = x;
      maxX = x;
    }
    if (minX < 0) continue;
    edgePoints.push({ x: minX, y }, { x: minX, y: y + 1 }, { x: maxX + 1, y }, { x: maxX + 1, y: y + 1 });
    if (y === 0) top = true;
    if (y === h - 1) bottom = true;
    if (minX === 0) left = true;
    if (maxX === w - 1) right = true;
  }
  return { area: bestArea, edgePoints, touchesAllEdges: top && bottom && left && right };
}

/** Andrew's monotone chain; returns the hull clockwise in screen coordinates. */
function convexHull(points: Point[]): Point[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Four hull points nearest the corners of the hull's minimum-area bounding rectangle. */
function fitQuad(hull: Point[]): Quad | null {
  let bestArea = Infinity;
  let bestAngle = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of hull) {
      const u = p.x * c + p.y * s;
      const v = -p.x * s + p.y * c;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < bestArea) {
      bestArea = area;
      bestAngle = angle;
    }
  }

  // In the rectangle's own frame the corners are the diagonal extremes.
  const c = Math.cos(bestAngle);
  const s = Math.sin(bestAngle);
  const frame = hull.map((p) => ({ p, u: p.x * c + p.y * s, v: -p.x * s + p.y * c }));
  const pick = (score: (f: (typeof frame)[number]) => number) =>
    frame.reduce((best, f) => (score(f) > score(best) ? f : best)).p;
  const cyclic = [
    pick((f) => -(f.u + f.v)),
    pick((f) => f.u - f.v),
    pick((f) => f.u + f.v),
    pick((f) => f.v - f.u),
  ];
  if (new Set(cyclic).size < 4 || cyclic.some((p, i) => dist(p, cyclic[(i + 1) % 4]) < 8)) return null;

  // Rotation keeps the clockwise order; start from the corner nearest the image's top-left.
  const start = cyclic.reduce((bi, p, i) => (p.x + p.y < cyclic[bi].x + cyclic[bi].y ? i : bi), 0);
  return [0, 1, 2, 3].map((k) => cyclic[(start + k) % 4]) as Quad;
}

// ---------- geometry ----------

/** 3x3 homography (h8 = 1) mapping each `from` point onto the matching `to` point. */
function homography(from: Point[], to: Point[]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i];
    const { x: u, y: v } = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination with partial pivoting on the 8x9 augmented matrix.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      for (let k = col; k < 9; k++) A[r][k] -= f * A[col][k];
    }
  }
  return A.map((row, i) => row[8] / row[i]);
}

export function polygonArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
