"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2Icon, FileUpIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSupabase } from "@/hooks/use-supabase";
import { findExistingWords, importWords, type ExistingWord } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { parseText } from "@/lib/import/parse-text";
import { normalizeTerm, toPinyin } from "@/lib/lang/zh";
import { loadStudySettings } from "@/lib/settings";
import { Scheduler } from "@/lib/srs/scheduler";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { cn } from "@/lib/utils";

type Row = {
  key: number;
  checked: boolean;
  term: string;
  reading: string;
  /** User typed the pinyin themselves: don't overwrite it when the term changes. */
  readingTouched: boolean;
  meaning: string;
  existing: ExistingWord | null;
  checking: boolean;
};

type Step = "input" | "review" | "done";

const SAMPLE = `注意 chú ý
认识 rènshi quen biết
了解 - hiểu rõ
知道、明白`;

export function ImportFlow() {
  const sb = useSupabase();
  const [step, setStep] = useState<Step>("input");
  const enrichQueue = useEnrichQueue();
  const [autoEnriched, setAutoEnriched] = useState(false);
  const [text, setText] = useState("");
  const [fromFile, setFromFile] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [info, setInfo] = useState<{ skipped: string[]; merged: number }>({ skipped: [], merged: 0 });
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ added: number; tagged: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);

  async function handleFile(file: File) {
    setText(await file.text());
    setFromFile(true);
  }

  async function analyse() {
    const parsed = parseText(text);
    if (parsed.entries.length === 0) {
      toast.error("Không tìm thấy từ tiếng Trung nào.");
      return;
    }
    setBusy(true);
    try {
      const existing = await findExistingWords(sb, parsed.entries.map((e) => e.term));
      setRows(
        parsed.entries.map((e) => {
          const found = existing.get(e.term) ?? null;
          return {
            key: nextKey.current++,
            checked: !found,
            term: e.term,
            reading: e.reading ?? toPinyin(e.term),
            readingTouched: !!e.reading,
            meaning: e.meaning ?? "",
            existing: found,
            checking: false,
          };
        }),
      );
      setInfo({ skipped: parsed.skipped, merged: parsed.merged });
      setStep("review");
    } catch (e) {
      toast.error(`Không kiểm tra được kho từ: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function patchRow(key: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  /** Term edited: normalise, refresh pinyin and re-check duplicates. */
  async function commitTerm(row: Row, raw: string) {
    const term = normalizeTerm(raw);
    if (term === row.term) return;
    const reading = row.readingTouched || !term ? row.reading : toPinyin(term);
    patchRow(row.key, { term, reading, checking: !!term });
    if (!term) return;
    try {
      const found = (await findExistingWords(sb, [term])).get(term) ?? null;
      patchRow(row.key, { existing: found, checked: !found, checking: false });
    } catch {
      patchRow(row.key, { checking: false });
    }
  }

  const selected = rows.filter((r) => r.checked && r.term);
  const duplicateTerms = findBatchDuplicates(rows);
  const newRows = selected.filter((r) => !r.existing && !duplicateTerms.has(r.key));
  const tagRows = selected.filter((r) => r.existing);
  const allChecked = rows.length > 0 && rows.every((r) => r.checked);

  async function save() {
    setBusy(true);
    try {
      const settings = await loadStudySettings(sb);
      const scheduler = await Scheduler.create(settings.retention);
      const res = await importWords(sb, scheduler, {
        newWords: newRows.map((r) => ({
          term: r.term,
          reading: r.reading.trim() || null,
          meaning_vi: r.meaning.trim() || null,
        })),
        existing: label.trim() ? tagRows.map((r) => r.existing!) : [],
        label: label.trim() || null,
        kind: fromFile ? "csv" : "manual",
      });
      setResult(res);
      setAutoEnriched(settings.autoEnrich && res.addedIds.length > 0);
      if (settings.autoEnrich) enrichQueue.enqueue(res.addedIds);
      setStep("done");
    } catch (e) {
      toast.error(`Lưu thất bại: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setText("");
    setRows([]);
    setLabel("");
    setFromFile(false);
    setResult(null);
    setStep("input");
  }

  if (step === "done" && result) {
    return (
      <div className="space-y-6 rounded-xl border p-6 text-center">
        <CheckCircle2Icon className="text-primary mx-auto size-10" />
        <div className="space-y-1">
          <p className="text-lg font-semibold">Đã thêm {result.added} từ mới vào kho</p>
          {result.tagged > 0 && (
            <p className="text-muted-foreground text-sm">Gắn nhãn cho {result.tagged} từ đã có.</p>
          )}
          {autoEnriched && (
            <p className="text-muted-foreground text-sm">
              AI đang bổ sung Hán Việt, cụm và ví dụ ở chế độ nền — bạn có thể ôn ngay.
            </p>
          )}
        </div>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/review" className={buttonVariants()}>
            Ôn ngay
          </Link>
          <Link href="/library" className={buttonVariants({ variant: "outline" })}>
            Xem kho từ
          </Link>
          <Button variant="ghost" onClick={restart}>
            Nạp tiếp
          </Button>
        </div>
      </div>
    );
  }

  if (step === "review") {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="label">Nhãn nguồn (áp cho cả lô)</Label>
          <Input
            id="label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Bài 12 – HSK4"
          />
        </div>

        <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <label className="flex min-h-11 items-center gap-2">
            <Checkbox
              checked={allChecked}
              onCheckedChange={(checked) => setRows((prev) => prev.map((r) => ({ ...r, checked })))}
            />
            Chọn tất cả ({rows.length})
          </label>
          {info.merged > 0 && <span>Gộp {info.merged} dòng trùng.</span>}
          {info.skipped.length > 0 && (
            <span title={info.skipped.join("\n")}>Bỏ qua {info.skipped.length} dòng không có chữ Hán.</span>
          )}
        </div>

        <ul className="divide-y rounded-xl border">
          {rows.map((row) => (
            <ReviewRow
              key={row.key}
              row={row}
              duplicate={duplicateTerms.has(row.key)}
              onPatch={(patch) => patchRow(row.key, patch)}
              onCommitTerm={(raw) => commitTerm(row, raw)}
            />
          ))}
        </ul>

        <div className="bg-background/95 sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t px-4 py-3 backdrop-blur sm:flex-row sm:items-center md:bottom-0">
          <p className="text-muted-foreground flex-1 text-sm">
            {newRows.length} từ mới
            {tagRows.length > 0 &&
              (label.trim()
                ? ` · gắn nhãn cho ${tagRows.length} từ đã có`
                : ` · ${tagRows.length} từ đã có (nhập nhãn nguồn để gắn)`)}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("input")} disabled={busy}>
              Quay lại
            </Button>
            <Button
              onClick={save}
              disabled={busy || (newRows.length === 0 && !(label.trim() && tagRows.length > 0))}
              className="flex-1 sm:flex-none"
            >
              {busy && <Loader2Icon className="animate-spin" />}
              Thêm {newRows.length} từ vào kho
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="text">Dán hoặc gõ từ vựng, mỗi dòng một từ</Label>
        <Textarea
          id="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFromFile(false);
          }}
          placeholder={SAMPLE}
          className="font-han min-h-56"
        />
        <p className="text-muted-foreground text-xs">
          Hỗ trợ: <span className="font-han">注意</span> · <span className="font-han">注意</span> chú ý ·{" "}
          <span className="font-han">注意</span> - để ý · <span className="font-han">注意</span>⇥zhùyì⇥chú ý (Anki) ·
          CSV · nhiều chữ cách nhau bởi dấu cách hoặc <span className="font-han">、</span>. Phồn thể tự chuyển sang
          giản thể.
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={fileInput}
          type="file"
          accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
        <Button variant="outline" onClick={() => fileInput.current?.click()}>
          <FileUpIcon /> Chọn file TXT / CSV
        </Button>
        <Button onClick={analyse} disabled={busy || !text.trim()} className="sm:ml-auto">
          {busy && <Loader2Icon className="animate-spin" />}
          Phân tích
        </Button>
      </div>
    </div>
  );
}

/** Rows whose (edited) term repeats an earlier row: only the first one is saved. */
function findBatchDuplicates(rows: Row[]) {
  const seen = new Set<string>();
  const dup = new Set<number>();
  for (const r of rows) {
    if (!r.term) continue;
    if (seen.has(r.term)) dup.add(r.key);
    seen.add(r.term);
  }
  return dup;
}

function ReviewRow({
  row,
  duplicate,
  onPatch,
  onCommitTerm,
}: {
  row: Row;
  duplicate: boolean;
  onPatch: (patch: Partial<Row>) => void;
  onCommitTerm: (raw: string) => void;
}) {
  const [termDraft, setTermDraft] = useState(row.term);
  const existing = row.existing;
  return (
    <li className={cn("flex gap-3 p-3", !row.checked && "opacity-60")}>
      <label className="flex min-h-11 min-w-8 items-start justify-center pt-3">
        <Checkbox checked={row.checked} onCheckedChange={(checked) => onPatch({ checked })} />
      </label>
      <div className="grid flex-1 gap-2 md:grid-cols-[9rem_10rem_1fr] md:items-center">
        <Input
          aria-label="Chữ Hán"
          value={termDraft}
          onChange={(e) => setTermDraft(e.target.value)}
          onBlur={() => {
            onCommitTerm(termDraft);
            setTermDraft(normalizeTerm(termDraft));
          }}
          className="font-han text-lg md:text-lg"
          lang="zh"
        />
        <Input
          aria-label="Pinyin"
          value={existing ? (existing.reading ?? "") : row.reading}
          disabled={!!existing}
          onChange={(e) => onPatch({ reading: e.target.value, readingTouched: true })}
        />
        <div className="flex items-center gap-2">
          <Input
            aria-label="Nghĩa"
            placeholder="Nghĩa tiếng Việt"
            value={existing ? (existing.meaning_vi ?? "") : row.meaning}
            disabled={!!existing}
            onChange={(e) => onPatch({ meaning: e.target.value })}
          />
          {row.checking ? (
            <Loader2Icon className="text-muted-foreground size-4 shrink-0 animate-spin" />
          ) : existing ? (
            <Badge variant="secondary" className="shrink-0">
              Đã có
            </Badge>
          ) : duplicate ? (
            <Badge variant="destructive" className="shrink-0">
              Trùng
            </Badge>
          ) : (
            <Badge variant="outline" className="shrink-0">
              Mới
            </Badge>
          )}
        </div>
      </div>
    </li>
  );
}
