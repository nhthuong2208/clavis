"use client";

import { useRef, useState } from "react";
import { FileTextIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { EXTRACT_TEXT_BATCH, type ExtractMode } from "@/lib/ai/prompts/extract";
import { compressCanvas, IMAGE_MAX_EDGE } from "@/lib/import/image";
import { closePdf, openPdf, pageText, renderPage, type PdfDocument } from "@/lib/import/pdf";
import { PDF_MODES, PDF_MODE_LABEL, batchPageTexts, formatPages, planPages, type PdfMode } from "@/lib/import/pdf-plan";
import { callExtract, type JobResult } from "./extract-jobs";
import { ExtractModeSelect } from "./extract-mode-select";

/** Pages per run, to keep cost and time predictable. */
const MAX_PAGES = 60;

const MODE_HINT: Record<PdfMode, string> = {
  auto: "Trang có chữ trích được thì gửi text (rẻ), trang scan thì gửi ảnh.",
  text: "Chỉ gửi text trích từ PDF — nhanh, rẻ; bỏ qua trang scan.",
  image: "Gửi ảnh từng trang — dùng khi PDF là bản scan hoặc chữ bị lỗi font.",
};

/** Source 3: PDF slides / exercises (PLAN §4.1). The PDF itself is never uploaded or stored. */
export function PdfSource({
  onStart,
}: {
  onStart: (jobs: { label: string; run: () => Promise<JobResult> }[]) => void;
}) {
  const [doc, setDoc] = useState<{ pdf: PdfDocument; name: string } | null>(null);
  const [opening, setOpening] = useState(false);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const [pdfMode, setPdfMode] = useState<PdfMode>("auto");
  const [mode, setMode] = useState<ExtractMode>("focus");
  const [planning, setPlanning] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function open(file: File) {
    setOpening(true);
    try {
      const pdf = await openPdf(file);
      if (doc) await closePdf(doc.pdf);
      setDoc({ pdf, name: file.name });
      setFrom(1);
      setTo(Math.min(pdf.numPages, MAX_PAGES));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Không mở được PDF.");
    } finally {
      setOpening(false);
    }
  }

  const total = doc?.pdf.numPages ?? 0;
  const rangeValid = !!doc && from >= 1 && to >= from && to <= total && to - from + 1 <= MAX_PAGES;

  async function start() {
    if (!doc || !rangeValid) return;
    setPlanning(true);
    try {
      const pdf = doc.pdf;
      const pages = [];
      for (let n = from; n <= to; n++) pages.push({ page: n, text: pdfMode === "image" ? "" : await pageText(pdf, n) });
      const { textPages, imagePages } = planPages(pages, pdfMode);
      const textJobs = batchPageTexts(textPages, EXTRACT_TEXT_BATCH).map((batch) => ({
        page: batch.pages[0],
        label: `${formatPages(batch.pages)} · text`,
        run: async (): Promise<JobResult> => ({
          entries: await callExtract({ mode, label: formatPages(batch.pages).toLowerCase(), text: batch.text }),
        }),
      }));
      const imageJobs = imagePages.map((n) => ({
        page: n,
        label: `Trang ${n} · ảnh`,
        run: async (): Promise<JobResult> => {
          const img = await compressCanvas(await renderPage(pdf, n, IMAGE_MAX_EDGE));
          const entries = await callExtract({
            mode,
            label: `trang ${n}`,
            image: { mediaType: "image/jpeg", base64: img.base64 },
          });
          return { entries, files: [img.blob] };
        },
      }));
      const jobs = [...textJobs, ...imageJobs].sort((a, b) => a.page - b.page);
      if (jobs.length === 0) {
        toast.error(
          pdfMode === "text"
            ? "Không trích được chữ nào từ các trang này (có thể là bản scan). Thử chế độ “Đọc như ảnh”."
            : "Không có trang nào để đọc.",
        );
        return;
      }
      onStart(jobs.map(({ label, run }) => ({ label, run })));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Không đọc được PDF.");
    } finally {
      setPlanning(false);
    }
  }

  return (
    <div className="space-y-4">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void open(file);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={opening}
        className="text-muted-foreground hover:bg-muted/50 flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-sm transition-colors"
      >
        {opening ? <Loader2Icon className="size-7 animate-spin" /> : <FileTextIcon className="size-7" />}
        {doc ? (
          <>
            <span className="text-foreground font-medium break-all">{doc.name}</span>
            <span>{total} trang · bấm để chọn file khác</span>
          </>
        ) : (
          <>
            <span className="text-foreground font-medium">Chọn file PDF</span>
            <span>Slide bài học, bài tập… File PDF không được tải lên hay lưu lại.</span>
          </>
        )}
      </button>

      {doc && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pdf-from">Từ trang</Label>
              <Input
                id="pdf-from"
                type="number"
                inputMode="numeric"
                min={1}
                max={total}
                value={from}
                onChange={(e) => setFrom(e.target.valueAsNumber)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pdf-to">Đến trang</Label>
              <Input
                id="pdf-to"
                type="number"
                inputMode="numeric"
                min={1}
                max={total}
                value={to}
                onChange={(e) => setTo(e.target.valueAsNumber)}
              />
            </div>
          </div>
          {!rangeValid && (
            <p className="text-sm text-red-700 dark:text-red-300">
              Khoảng trang không hợp lệ (1–{total}, tối đa {MAX_PAGES} trang mỗi lần).
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="pdf-mode">Cách đọc</Label>
            <NativeSelect id="pdf-mode" value={pdfMode} onChange={(e) => setPdfMode(e.target.value as PdfMode)}>
              {PDF_MODES.map((m) => (
                <option key={m} value={m}>
                  {PDF_MODE_LABEL[m]}
                </option>
              ))}
            </NativeSelect>
            <p className="text-muted-foreground text-xs">{MODE_HINT[pdfMode]}</p>
          </div>
          <ExtractModeSelect value={mode} onChange={setMode} />
          <Button onClick={start} disabled={!rangeValid || planning} className="w-full sm:w-auto">
            {planning && <Loader2Icon className="animate-spin" />}
            Đọc trang {from}–{to} bằng AI
          </Button>
        </>
      )}
    </div>
  );
}
