/** Page layout for the receipt PDF, in millimetres. Pure so the on-screen preview and the PDF share it. */

export type PdfOptions = {
  orientation: "portrait" | "landscape";
  /** auto: fit each receipt to a column width and pack columns; grid: fixed N per page. */
  mode: "auto" | "grid";
  columns: number;
  perPage: number;
  grayscale: boolean;
  captions: boolean;
  order: "seq" | "date";
};

export const DEFAULT_OPTIONS: PdfOptions = {
  orientation: "portrait",
  mode: "auto",
  columns: 3,
  perPage: 4,
  grayscale: false,
  captions: true,
  order: "seq",
};

export const PER_PAGE_CHOICES = [1, 2, 4, 6, 8, 9] as const;

const A4 = { w: 210, h: 297 };
export const MARGIN = 10;
export const GAP = 5;
export const CAPTION_H = 4;

export type LayoutItem = { width: number; height: number };
export type Placement = { index: number; x: number; y: number; w: number; h: number };
export type Layout = { pageW: number; pageH: number; pages: Placement[][] };

export function computeLayout(items: LayoutItem[], opts: PdfOptions): Layout {
  const pageW = opts.orientation === "portrait" ? A4.w : A4.h;
  const pageH = opts.orientation === "portrait" ? A4.h : A4.w;
  const contentW = pageW - MARGIN * 2;
  const contentH = pageH - MARGIN * 2;
  const captionH = opts.captions ? CAPTION_H : 0;
  const pages =
    opts.mode === "auto"
      ? packColumns(items, opts.columns, contentW, contentH, captionH)
      : packGrid(items, opts.perPage, opts.orientation, contentW, contentH, captionH);
  return { pageW, pageH, pages };
}

/**
 * Masonry packing: every receipt is scaled to the column width (or shrunk further if it would be taller
 * than the page) and dropped into the shortest column; when it doesn't fit there, a new page starts.
 */
function packColumns(
  items: LayoutItem[],
  columns: number,
  contentW: number,
  contentH: number,
  captionH: number,
): Placement[][] {
  const colW = (contentW - GAP * (columns - 1)) / columns;
  const maxH = contentH - captionH;
  const pages: Placement[][] = [];
  let page: Placement[] = [];
  let colY = new Array<number>(columns).fill(0);

  items.forEach((item, index) => {
    let w = colW;
    let h = (colW * item.height) / item.width;
    if (h > maxH) {
      h = maxH;
      w = (h * item.width) / item.height;
    }
    const slot = h + captionH;

    let col = shortest(colY);
    if (colY[col] + slot > contentH + 0.01) {
      pages.push(page);
      page = [];
      colY = colY.fill(0);
      col = 0;
    }
    page.push({ index, x: MARGIN + col * (colW + GAP) + (colW - w) / 2, y: MARGIN + colY[col], w, h });
    colY[col] += slot + GAP;
  });
  if (page.length) pages.push(page);
  return pages;
}

function packGrid(
  items: LayoutItem[],
  perPage: number,
  orientation: PdfOptions["orientation"],
  contentW: number,
  contentH: number,
  captionH: number,
): Placement[][] {
  let [cols, rows] = gridShape(perPage);
  if (orientation === "landscape") [cols, rows] = [rows, cols];
  const cellW = (contentW - GAP * (cols - 1)) / cols;
  const cellH = (contentH - GAP * (rows - 1)) / rows;
  const pages: Placement[][] = [];

  items.forEach((item, index) => {
    const slotIndex = index % perPage;
    if (slotIndex === 0) pages.push([]);
    const col = slotIndex % cols;
    const row = Math.floor(slotIndex / cols);
    const scale = Math.min(cellW / item.width, (cellH - captionH) / item.height);
    const w = item.width * scale;
    const h = item.height * scale;
    pages[pages.length - 1].push({
      index,
      x: MARGIN + col * (cellW + GAP) + (cellW - w) / 2,
      y: MARGIN + row * (cellH + GAP),
      w,
      h,
    });
  });
  return pages;
}

/** [columns, rows] for portrait pages; receipts are tall, so prefer more columns than rows. */
function gridShape(perPage: number): [number, number] {
  switch (perPage) {
    case 1:
      return [1, 1];
    case 2:
      return [2, 1];
    case 4:
      return [2, 2];
    case 6:
      return [3, 2];
    case 8:
      return [4, 2];
    default:
      return [3, 3];
  }
}

function shortest(ys: number[]): number {
  return ys.reduce((best, y, i) => (y < ys[best] ? i : best), 0);
}
