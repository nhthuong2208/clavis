"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, FileSpreadsheetIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { useSupabase } from "@/hooks/use-supabase";
import { applyVocabMerge, loadMergeExisting, loadVocabLayouts, saveVocabLayouts } from "@/lib/db/vocab-import";
import { errorMessage } from "@/lib/errors";
import { HSK_LEVELS, hskLabel, isHskLevel, type HskLevel } from "@/lib/hsk/levels";
import { layoutSignature, rememberLayouts, type VocabLayouts } from "@/lib/import/vocab-layout";
import { FILE_TAG, OUTSIDE_HSK_TAG, planVocabMerge, type MergePlan } from "@/lib/import/vocab-merge";
import {
  SKIP_REASON_LABEL,
  VOCAB_FIELDS,
  VOCAB_FIELD_LABEL,
  csvToSheet,
  parseVocabSheets,
  readXlsxSheets,
  type ColumnMap,
  type RawSheet,
  type SheetReport,
  type VocabParseOptions,
} from "@/lib/import/xlsx-vocab";
import { cn } from "@/lib/utils";

/** PLAN §11.2: "File từ vựng (Excel/CSV)" — choose file → sheets & levels → columns → preview → dry run → import. */

type SheetChoice = {
  include: boolean;
  /** "auto" = level from the sheet name or a level column. */
  level: "auto" | HskLevel;
  columns: ColumnMap;
  /** Selected values of the group column; null = every row. */
  groups: string[] | null;
};

type Stage = "pick" | "configure" | "report" | "writing" | "done";

const PREVIEW_ROWS = 20;
const FIELD_ORDER = VOCAB_FIELDS;

function columnLetter(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

async function readFile(file: File): Promise<RawSheet[]> {
  const name = file.name.replace(/\.[^.]+$/, "");
  if (/\.xlsx$/i.test(file.name)) return readXlsxSheets(await file.arrayBuffer());
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return [csvToSheet(name, await file.text())];
  throw new Error("Chỉ hỗ trợ file .xlsx hoặc .csv.");
}

function initialChoices(reports: SheetReport[], memory: VocabLayouts): Record<string, SheetChoice> {
  return Object.fromEntries(
    reports.map((r) => {
      const remembered = r.headers.length ? memory.layouts[layoutSignature(r.headers)] : undefined;
      return [
        r.sheet,
        {
          include: r.status === "ok" || r.status === "no_level",
          level: "auto",
          columns: remembered?.columns ?? r.columns,
          groups: remembered?.groups ?? null,
        } satisfies SheetChoice,
      ];
    }),
  );
}

function toOptions(choices: Record<string, SheetChoice>): VocabParseOptions {
  const opts: Required<VocabParseOptions> = { columns: {}, levels: {}, groups: {} };
  for (const [sheet, c] of Object.entries(choices)) {
    opts.columns[sheet] = c.columns;
    if (!c.include) opts.levels[sheet] = "skip";
    else if (c.level !== "auto") opts.levels[sheet] = c.level;
    if (c.groups) opts.groups[sheet] = c.groups;
  }
  return opts;
}

export function VocabFileSource() {
  const sb = useSupabase();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("pick");
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<RawSheet[]>([]);
  const [memory, setMemory] = useState<VocabLayouts>({ layouts: {} });
  const [choices, setChoices] = useState<Record<string, SheetChoice>>({});
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [written, setWritten] = useState<{ inserted: number; updated: number } | null>(null);

  const result = useMemo(() => (sheets.length ? parseVocabSheets(sheets, toOptions(choices)) : null), [sheets, choices]);
  const missingLevel = result?.sheets.filter((r) => r.status === "no_level") ?? [];
  const errorRows = result?.sheets.reduce((n, r) => n + r.skipped.length, 0) ?? 0;

  async function pick(file: File) {
    setBusy(true);
    try {
      const [raw, mem] = await Promise.all([readFile(file), loadVocabLayouts(sb).catch(() => ({ layouts: {} }))]);
      const first = parseVocabSheets(raw);
      setFileName(file.name);
      setSheets(raw);
      setMemory(mem);
      setChoices(initialChoices(first.sheets, mem));
      setStage("configure");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  function patch(sheet: string, p: Partial<SheetChoice>) {
    setChoices((prev) => ({ ...prev, [sheet]: { ...prev[sheet], ...p } }));
    setPlan(null);
  }

  async function dryRun() {
    if (!result) return;
    setBusy(true);
    try {
      const existing = await loadMergeExisting(sb);
      setPlan(planVocabMerge(result.rows, existing));
      setStage("report");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function write() {
    if (!plan || !result) return;
    setStage("writing");
    setProgress({ done: 0, total: plan.inserts.length + plan.updates.length });
    try {
      const done = await applyVocabMerge(sb, plan, setProgress);
      const used = result.sheets
        .filter((r) => r.status === "ok")
        .map((r) => ({ headers: r.headers, columns: choices[r.sheet].columns, groups: choices[r.sheet].groups ?? undefined }));
      await saveVocabLayouts(sb, rememberLayouts(memory, used)).catch(() => undefined);
      setWritten(done);
      setStage("done");
    } catch (e) {
      toast.error(errorMessage(e), {
        description: "Phần đã ghi được giữ lại; chạy lại sẽ tiếp tục mà không tạo trùng.",
      });
      setStage("report");
    }
  }

  function reset() {
    setStage("pick");
    setSheets([]);
    setPlan(null);
    setWritten(null);
  }

  if (stage === "pick") {
    return (
      <div className="space-y-3 rounded-xl border border-dashed p-6 text-center">
        <FileSpreadsheetIcon className="text-muted-foreground mx-auto size-8" />
        <p className="text-sm">
          File Excel (.xlsx), mỗi sheet một cấp, cột: STT · Từ vựng · Pinyin · Nghĩa · Tiếng Anh (· Hán Việt · Loại
          từ). Hoặc một file CSV.
        </p>
        <p className="text-muted-foreground text-xs">
          Từ đã có trong kho chỉ được điền ô còn trống; từ ngoài danh sách HSK 2025 được thêm ở trạng thái Chưa học.
          Luôn xem báo cáo trước khi ghi.
        </p>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])}
        />
        <Button onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2Icon className="animate-spin" /> : <FileSpreadsheetIcon />}
          {busy ? "Đang đọc file…" : "Chọn file"}
        </Button>
      </div>
    );
  }

  if (stage === "done" && written) {
    return (
      <div className="space-y-4 rounded-xl border p-6 text-center">
        <CheckCircle2Icon className="text-primary mx-auto size-10" />
        <p className="font-medium">
          Đã thêm {written.inserted} từ mới, cập nhật {written.updated} từ.
        </p>
        <p className="text-muted-foreground text-sm">
          Từ mới có nhãn “{OUTSIDE_HSK_TAG}” (lọc trong Kho từ: Cấp HSK → Ngoài HSK 2025).
        </p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/library" className={buttonVariants({ variant: "outline" })}>
            Mở Kho từ
          </Link>
          <Button onClick={reset}>Nạp file khác</Button>
        </div>
      </div>
    );
  }

  if ((stage === "report" || stage === "writing") && plan) {
    const r = plan.report;
    const writing = stage === "writing";
    const total = plan.inserts.length + plan.updates.length;
    return (
      <div className="space-y-4">
        <div className="space-y-3 rounded-xl border p-4">
          <h2 className="font-medium">Báo cáo chạy thử (chưa ghi gì)</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
            <dt>Khớp từ đã có trong kho</dt>
            <dd className="text-right tabular-nums">
              {r.matched} <span className="text-muted-foreground">(HSK: {r.matchedHsk})</span>
            </dd>
            <dt>Từ mới (Chưa học, ngoài HSK 2025)</dt>
            <dd className="text-right tabular-nums">{r.inserted}</dd>
            <dt>Pinyin khác đề cương</dt>
            <dd className="text-right tabular-nums">{r.pinyinDiff.length}</dd>
            <dt>Điền nghĩa / tiếng Anh / Hán Việt / loại từ còn trống</dt>
            <dd className="text-right tabular-nums">
              {r.filled.meaning_vi} / {r.filled.gloss_en} / {r.filled.han_viet} / {r.filled.pos}
            </dd>
            <dt>Từ được cập nhật · không đổi</dt>
            <dd className="text-right tabular-nums">
              {plan.updates.length} · {r.unchanged}
            </dd>
            <dt>Dòng lỗi (bỏ qua)</dt>
            <dd className="text-right tabular-nums">{errorRows}</dd>
          </dl>
          {r.pinyinDiff.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Pinyin khác (giữ pinyin đề cương, lưu bản của file):{" "}
              {r.pinyinDiff.slice(0, 10).map((d) => (
                <span key={d.term} className="mr-2 inline-block">
                  <span className="font-han">{d.term}</span> {d.reading} → {d.file}
                </span>
              ))}
            </p>
          )}
          {plan.inserts.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Ví dụ từ mới:{" "}
              <span className="font-han" lang="zh">
                {plan.inserts.slice(0, 15).map((i) => i.term).join(" ")}
              </span>{" "}
              — nhãn “{FILE_TAG}”, “{OUTSIDE_HSK_TAG}”.
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            Không đổi trạng thái, không tạo thẻ ôn, không ghi đè ô bạn đã điền.
          </p>
        </div>
        {writing && (
          <div className="space-y-1">
            <div className="bg-muted h-2 overflow-hidden rounded-full">
              <div
                className="bg-primary h-full transition-[width]"
                style={{ width: `${total ? (progress.done / total) * 100 : 0}%` }}
              />
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">
              Đang ghi {progress.done}/{progress.total}…
            </p>
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setStage("configure")} disabled={writing}>
            Quay lại
          </Button>
          <Button onClick={write} disabled={writing || total === 0}>
            {writing && <Loader2Icon className="animate-spin" />}
            {total === 0 ? "Không có gì để nạp" : `Nạp: thêm ${plan.inserts.length}, cập nhật ${plan.updates.length}`}
          </Button>
        </div>
      </div>
    );
  }

  // configure
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <FileSpreadsheetIcon className="text-muted-foreground size-4" />
        <span className="font-medium">{fileName}</span>
        <span className="text-muted-foreground">
          · {sheets.length} sheet · {result?.rows.length ?? 0} từ khác nhau
          {result && result.duplicates.length > 0 && ` · ${result.duplicates.length} từ trùng giữa các sheet (giữ cấp thấp nhất)`}
        </span>
        <Button variant="ghost" size="sm" onClick={reset} className="ml-auto">
          Đổi file
        </Button>
      </div>

      {result?.sheets.map((report) => (
        <SheetCard
          key={report.sheet}
          report={report}
          raw={sheets.find((s) => s.name === report.sheet)!}
          choice={choices[report.sheet]}
          preview={result.rows.filter((r) => r.sheet === report.sheet).slice(0, PREVIEW_ROWS)}
          onChange={(p) => patch(report.sheet, p)}
        />
      ))}

      <div className="bg-background/95 sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t px-4 py-3 backdrop-blur sm:flex-row sm:items-center md:bottom-0">
        <p className="text-muted-foreground flex-1 text-sm">
          {missingLevel.length > 0
            ? `Chọn cấp cho: ${missingLevel.map((r) => r.sheet).join(", ")}`
            : `${result?.rows.length ?? 0} từ sẽ được so với kho${errorRows ? ` · ${errorRows} dòng lỗi bị bỏ qua` : ""}`}
        </p>
        <Button onClick={dryRun} disabled={busy || missingLevel.length > 0 || !result?.rows.length}>
          {busy && <Loader2Icon className="animate-spin" />}
          Chạy thử &amp; xem báo cáo
        </Button>
      </div>
    </div>
  );
}

function SheetCard({
  report,
  raw,
  choice,
  preview,
  onChange,
}: {
  report: SheetReport;
  raw: RawSheet;
  choice: SheetChoice;
  preview: ReturnType<typeof parseVocabSheets>["rows"];
  onChange: (p: Partial<SheetChoice>) => void;
}) {
  const noHeader = report.status === "no_header";
  const included = choice.include && !noHeader;
  const headers = report.headers.length ? report.headers : (raw.rows[0] ?? []);
  const groupValues = Object.entries(report.groupCounts);
  const autoLabel =
    report.levelSource === "name"
      ? `Tự nhận: ${hskLabel(report.level!)}`
      : report.levelSource === "column"
        ? `Theo cột “${report.headers[report.columns.level!]}”`
        : "Chưa rõ — chọn cấp";

  return (
    <section className={cn("space-y-3 rounded-xl border p-4", !included && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex min-h-11 items-center gap-2 font-medium md:min-h-0">
          <Checkbox checked={included} disabled={noHeader} onCheckedChange={(include) => onChange({ include })} />
          {report.sheet}
        </label>
        {included && report.status === "ok" && <Badge variant="secondary">{report.rows} từ</Badge>}
        {noHeader && <span className="text-muted-foreground text-sm">Không tìm thấy dòng tiêu đề (bỏ qua)</span>}
        {included && (
          <NativeSelect
            aria-label={`Cấp của sheet ${report.sheet}`}
            className="ml-auto w-full sm:w-56"
            value={choice.level}
            onChange={(e) => onChange({ level: isHskLevel(e.target.value) ? e.target.value : "auto" })}
          >
            <option value="auto">{autoLabel}</option>
            {HSK_LEVELS.map((l) => (
              <option key={l} value={l}>
                Cả sheet: {hskLabel(l)}
              </option>
            ))}
          </NativeSelect>
        )}
      </div>

      {included && (
        <>
          <p className="text-muted-foreground text-xs">
            Tiêu đề ở dòng {report.headerRow} · STT{" "}
            {report.sttMissing.length ? `thiếu ${report.sttMissing.length} số` : "liên tục"}
            {report.repeated.length > 0 && ` · ${report.repeated.length} từ lặp lại (gộp nghĩa)`}
            {report.blank > 0 && ` · ${report.blank} dòng trống`}
            {report.cleaned.watermark > 0 && ` · xoá chữ ký từ điển ở ${report.cleaned.watermark} ô`}
            {report.cleaned.badPos > 0 && ` · bỏ ${report.cleaned.badPos} ô “Loại từ” ghi nhầm nghĩa`}
            {report.filtered > 0 && ` · ${report.filtered} dòng khác phân loại đã chọn`}
          </p>

          {groupValues.length > 0 && (
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">Nạp những nhóm ({VOCAB_FIELD_LABEL.group})</legend>
              {groupValues.map(([value, n]) => {
                const on = choice.groups ? choice.groups.includes(value) : true;
                return (
                  <label key={value} className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
                    <Checkbox
                      checked={on}
                      onCheckedChange={(checked) => {
                        const current = choice.groups ?? groupValues.map(([v]) => v);
                        const next = checked ? [...current, value] : current.filter((v) => v !== value);
                        onChange({ groups: next.length === groupValues.length ? null : next });
                      }}
                    />
                    {value} <span className="text-muted-foreground">({n})</span>
                  </label>
                );
              })}
            </fieldset>
          )}

          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium md:min-h-8">
              Ghép cột (đã đoán sẵn, sửa được)
            </summary>
            <div className="grid gap-2 pt-2 sm:grid-cols-2">
              {FIELD_ORDER.map((field) => (
                <label key={field} className="grid grid-cols-[7rem_1fr] items-center gap-2 text-sm">
                  {VOCAB_FIELD_LABEL[field]}
                  <NativeSelect
                    value={choice.columns[field] ?? ""}
                    onChange={(e) => {
                      const columns = { ...choice.columns };
                      if (e.target.value === "") delete columns[field];
                      else columns[field] = Number(e.target.value);
                      onChange({ columns });
                    }}
                  >
                    <option value="">— Không có —</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {columnLetter(i)}: {h || "(trống)"}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              ))}
            </div>
          </details>

          {report.skipped.length > 0 && (
            <details>
              <summary className="text-muted-foreground flex min-h-11 cursor-pointer items-center text-sm md:min-h-8">
                {report.skipped.length} dòng bị bỏ qua
              </summary>
              <ul className="text-muted-foreground max-h-40 space-y-0.5 overflow-y-auto pt-1 text-xs">
                {report.skipped.map((s) => (
                  <li key={s.row}>
                    Dòng {s.row}: {SKIP_REASON_LABEL[s.reason]} — {s.text}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {preview.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium md:min-h-8">
                Xem trước {preview.length} dòng đầu
              </summary>
              <div className="overflow-x-auto pt-2">
                <table className="w-full min-w-[36rem] text-left text-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-2 font-normal">STT</th>
                      <th className="py-1 pr-2 font-normal">Từ</th>
                      <th className="py-1 pr-2 font-normal">Pinyin</th>
                      <th className="py-1 pr-2 font-normal">Nghĩa</th>
                      <th className="py-1 pr-2 font-normal">Tiếng Anh</th>
                      <th className="py-1 font-normal">Cấp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {preview.map((row) => (
                      <tr key={row.term}>
                        <td className="py-1 pr-2 tabular-nums">{row.stt ?? ""}</td>
                        <td className="font-han py-1 pr-2 text-sm" lang="zh">
                          {row.term}
                        </td>
                        <td className="py-1 pr-2">{row.pinyin}</td>
                        <td className="max-w-48 truncate py-1 pr-2" title={row.meaning_vi ?? ""}>
                          {row.meaning_vi}
                        </td>
                        <td className="max-w-40 truncate py-1 pr-2" title={row.gloss_en ?? ""}>
                          {row.gloss_en}
                        </td>
                        <td className="py-1">{row.level ? hskLabel(row.level) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
