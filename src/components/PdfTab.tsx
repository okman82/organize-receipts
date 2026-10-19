import { useCallback, useMemo, useState } from "react";
import { CAPTION_H, computeLayout, DEFAULT_OPTIONS, PER_PAGE_CHOICES, type PdfOptions } from "../lib/layout";
import { buildPdf, captionFor } from "../lib/pdf";
import type { ReceiptWithImage } from "../lib/store";
import { ExportButtons } from "./ExportButtons";

const OPTIONS_KEY = "pdfOptions";

export function PdfTab({ receipts, folderName }: { receipts: ReceiptWithImage[]; folderName: string }) {
  const [opts, setOpts] = useState<PdfOptions>(loadOptions);

  const ordered = useMemo(() => {
    if (opts.order === "seq") return receipts;
    return [...receipts].sort((a, b) => (a.data?.date ?? "9999").localeCompare(b.data?.date ?? "9999") || a.seq - b.seq);
  }, [receipts, opts.order]);
  const layout = useMemo(() => computeLayout(ordered, opts), [ordered, opts]);

  const change = (patch: Partial<PdfOptions>) => {
    const next = { ...opts, ...patch };
    setOpts(next);
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
    } catch {
      /* not persisted in private mode */
    }
  };

  const build = useCallback(
    (onProgress: (text: string) => void) => buildPdf(ordered, opts, folderName, (done, total) => onProgress(`${done}/${total}`)),
    [ordered, opts, folderName],
  );

  if (receipts.length === 0) return <p className="empty">PDF로 만들 영수증이 없습니다.</p>;

  return (
    <section className="pdf-tab">
      <div className="pdf-options">
        <Segment
          label="배치"
          value={opts.mode}
          options={[
            ["auto", "자동 맞춤"],
            ["grid", "칸 고정"],
          ]}
          onChange={(mode) => change({ mode })}
        />
        {opts.mode === "auto" ? (
          <Segment
            label="열 수"
            value={String(opts.columns)}
            options={[2, 3, 4, 5].map((n) => [String(n), `${n}열`] as [string, string])}
            onChange={(v) => change({ columns: Number(v) })}
          />
        ) : (
          <Segment
            label="페이지당"
            value={String(opts.perPage)}
            options={PER_PAGE_CHOICES.map((n) => [String(n), `${n}장`] as [string, string])}
            onChange={(v) => change({ perPage: Number(v) })}
          />
        )}
        <Segment
          label="용지"
          value={opts.orientation}
          options={[
            ["portrait", "A4 세로"],
            ["landscape", "A4 가로"],
          ]}
          onChange={(orientation) => change({ orientation })}
        />
        <Segment
          label="순서"
          value={opts.order}
          options={[
            ["seq", "번호순"],
            ["date", "날짜순"],
          ]}
          onChange={(order) => change({ order })}
        />
        <div className="checks">
          <label className="switch">
            <input type="checkbox" checked={opts.captions} onChange={(e) => change({ captions: e.target.checked })} />
            <span>번호·날짜·금액 표시</span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={opts.grayscale} onChange={(e) => change({ grayscale: e.target.checked })} />
            <span>흑백(선명하게, 용량↓)</span>
          </label>
        </div>
        <p className="export-summary">
          A4 {layout.pages.length}쪽 · 영수증 {receipts.length}장
        </p>
        <ExportButtons label="PDF" fileName="receipts.pdf" mimeType="application/pdf" build={build} block />
      </div>

      <div className="pdf-preview" aria-label="PDF 미리보기">
        {layout.pages.map((page, i) => (
          <figure key={i} className="page-wrap">
            <div className="page" style={{ aspectRatio: `${layout.pageW} / ${layout.pageH}` }}>
              {page.map((p) => {
                const r = ordered[p.index];
                return (
                  <div key={r.id}>
                    <img
                      src={r.url}
                      alt=""
                      className={opts.grayscale ? "gray" : undefined}
                      style={{
                        left: pct(p.x, layout.pageW),
                        top: pct(p.y, layout.pageH),
                        width: pct(p.w, layout.pageW),
                        height: pct(p.h, layout.pageH),
                      }}
                    />
                    {opts.captions && (
                      <span
                        className="page-caption"
                        style={{
                          left: pct(p.x, layout.pageW),
                          top: pct(p.y + p.h + 0.4, layout.pageH),
                          width: pct(p.w, layout.pageW),
                          height: pct(CAPTION_H, layout.pageH),
                        }}
                      >
                        {captionFor(r)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <figcaption>
              {i + 1} / {layout.pages.length}쪽 · {page.length}장
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function Segment<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segment-row">
      <span className="segment-label">{label}</span>
      <div className="segment" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} role="radio" aria-checked={v === value} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const pct = (v: number, total: number) => `${(v / total) * 100}%`;

function loadOptions(): PdfOptions {
  try {
    return { ...DEFAULT_OPTIONS, ...JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? "{}") };
  } catch {
    return DEFAULT_OPTIONS;
  }
}
