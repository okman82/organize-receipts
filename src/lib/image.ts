import { detectReceipt, padQuad, refineQuad, warpQuad, type Quad } from "./crop";

/** Longest side of a stored receipt photo. Keeps small print legible while keeping uploads and IndexedDB small. */
const MAX_SIDE = 2000;
const JPEG_QUALITY = 0.85;

export type ProcessedImage = { blob: Blob; width: number; height: number };

export type ProcessedPhoto = ProcessedImage & {
  /** Uncropped photo (MAX_SIDE JPEG), kept so the crop can be adjusted later; null when nothing was cropped. */
  original: Blob | null;
  crop: Quad | null;
};

/**
 * Decodes a camera/gallery file with EXIF orientation applied and downsizes it to MAX_SIDE as JPEG.
 * With `autoCrop`, also finds the receipt and flattens it from the full-resolution decode.
 */
export async function processPhoto(file: Blob, autoCrop: boolean): Promise<ProcessedPhoto> {
  const source = await decode(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
    const width = Math.round(source.width * scale);
    const height = Math.round(source.height * scale);
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source.image, 0, 0, width, height);
    const whole = { blob: await toJpeg(canvas), width, height };

    const crop = autoCrop ? detectReceipt(source.image, source.width, source.height) : null;
    if (!crop) return { ...whole, original: null, crop: null };
    const flat = warpQuad(source.image, source.width, source.height, crop, MAX_SIDE);
    return { blob: await toJpeg(flat), width: flat.width, height: flat.height, original: whole.blob, crop };
  } finally {
    source.close();
  }
}

/** Re-crops a stored original with `quad`, then applies `rotation` (clockwise degrees). */
export async function renderCrop(original: Blob, quad: Quad, rotation: number): Promise<ProcessedImage> {
  const source = await decode(original);
  try {
    const flat = warpQuad(source.image, source.width, source.height, quad, MAX_SIDE);
    return rotation ? rotateCanvas(flat, rotation) : { blob: await toJpeg(flat), width: flat.width, height: flat.height };
  } finally {
    source.close();
  }
}

/** Snaps the AI's rough receipt corners to the paper edges in `blob`, then pads them; null if nothing to crop. */
export async function aiCropQuad(blob: Blob, quad: Quad): Promise<Quad | null> {
  const source = await decode(blob);
  try {
    return padQuad(refineQuad(source.image, source.width, source.height, quad));
  } finally {
    source.close();
  }
}

/** Finds the receipt corners in an image blob (for the crop editor's "자동" button). */
export async function detectInBlob(blob: Blob): Promise<Quad | null> {
  const source = await decode(blob);
  try {
    return detectReceipt(source.image, source.width, source.height);
  } finally {
    source.close();
  }
}

type Decoded = { image: CanvasImageSource; width: number; height: number; close: () => void };

async function decode(file: Blob): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    // Older mobile Safari rejects ImageBitmap options; an <img> applies EXIF orientation by itself.
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("이 형식의 사진은 열 수 없습니다. (HEIC라면 JPEG로 저장해서 다시 올려 주세요)");
    }
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

/** Rotates an image clockwise by 90, 180 or 270 degrees. */
export async function rotateImage(blob: Blob, degrees: number): Promise<ProcessedImage> {
  const source = await decode(blob);
  try {
    const canvas = makeCanvas(source.width, source.height);
    canvas.getContext("2d")!.drawImage(source.image, 0, 0);
    return rotateCanvas(canvas, degrees);
  } finally {
    source.close();
  }
}

async function rotateCanvas(src: HTMLCanvasElement, degrees: number): Promise<ProcessedImage> {
  const turns = (((Math.round(degrees / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  const swap = turns % 2 === 1;
  const canvas = makeCanvas(swap ? src.height : src.width, swap ? src.width : src.height);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return { blob: await toJpeg(canvas), width: canvas.width, height: canvas.height };
}

/**
 * Resamples an image to the given pixel size for PDF output, optionally converting it to
 * high-contrast grayscale (thermal-paper receipts read better and the file gets smaller).
 */
export async function renderForPrint(
  blob: Blob,
  width: number,
  height: number,
  grayscale: boolean,
): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (grayscale) {
      const img = ctx.getImageData(0, 0, width, height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        // Mild contrast stretch around mid-gray so faded thermal print darkens.
        const v = Math.max(0, Math.min(255, (y - 128) * 1.25 + 140));
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      ctx.putImageData(img, 0, 0);
    }
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      // A null blob usually means the phone ran out of memory for the canvas.
      (b) => (b ? resolve(b) : reject(new Error("사진 변환에 실패했습니다 (메모리 부족일 수 있습니다)."))),
      "image/jpeg",
      JPEG_QUALITY,
    ),
  );
}

/** Rejects with `message` if `promise` hasn't settled within `ms`, so a stuck step can't freeze the UI. */
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}
