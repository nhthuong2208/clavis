"use client";

import { useEffect, useState } from "react";
import { BookOpenIcon, ChevronLeftIcon, ChevronRightIcon, EyeIcon, Loader2Icon, Volume2Icon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useSupabase } from "@/hooks/use-supabase";
import { callAI } from "@/lib/ai/client";
import { DEFAULT_DRILL_COUNT, DRILL_COUNTS, type DrillItem } from "@/lib/ai/prompts/drill";
import { VERDICT_LABEL, type GradeResult } from "@/lib/ai/prompts/grade";
import { drillPayloadSchema as payloadSchema, type DrillPayload } from "@/lib/context/drill-payload";
import { DRILL_SOURCES, DRILL_SOURCE_LABEL, displayDrillTitle, drillTitle, type DrillSource } from "@/lib/context/drill";
import { loadAllTags, loadDrillTargets } from "@/lib/db/drill-sources";
import { createNote, getNote, updateNotePayload } from "@/lib/db/notes";
import { errorMessage } from "@/lib/errors";
import { toPinyin } from "@/lib/lang/zh";
import { speak } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { AddAllToLibraryButton, AddToLibraryButton, useLibraryTerms, type LibraryItem } from "./add-to-library";
import { AiWorking, SavedNotes } from "./saved-notes";


/** PLAN §4.3b — Luyện dịch Việt → Trung (tasks `drill` + `grade`). */
export function DrillTool() {
  const sb = useSupabase();
  const [source, setSource] = useState<DrillSource>("recent");
  const [tags, setTags] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [count, setCount] = useState<number>(DEFAULT_DRILL_COUNT);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<{ id: string | null; payload: DrillPayload } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (source !== "tag" || tags.length > 0) return;
    loadAllTags(sb)
      .then((t) => {
        setTags(t);
        setTag((cur) => cur || t[0] || "");
      })
      .catch((e) => toast.error(errorMessage(e)));
  }, [sb, source, tags.length]);

  async function start() {
    setBusy(true);
    setSession(null);
    try {
      const targets = await loadDrillTargets(sb, source, count, source === "tag" ? tag : undefined);
      if (targets.length === 0) {
        toast.error(
          source === "recent"
            ? "3 ngày qua chưa ôn từ nào — chọn nguồn khác."
            : source === "due"
              ? "Không có thẻ nào sắp đến hạn — chọn nguồn khác."
              : "Không tìm thấy từ nào.",
        );
        return;
      }
      const { items } = await callAI<{ items: DrillItem[] }>("/api/ai/drill", { targets, count });
      if (items.length === 0) throw new Error("AI không tạo được câu nào, hãy thử lại.");
      const payload: DrillPayload = {
        source,
        tag: source === "tag" ? tag : undefined,
        items,
        answers: items.map(() => null),
        grades: items.map(() => null),
      };
      const title = drillTitle(source, source === "tag" ? tag : undefined, items[0].vi);
      let id: string | null = null;
      try {
        id = (await createNote(sb, "drill", title.slice(0, 120), payload)).id;
        setVersion((v) => v + 1);
      } catch (e) {
        toast.warning(`Chưa lưu được bài: ${errorMessage(e)}`);
      }
      setSession({ id, payload });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function open(id: string) {
    try {
      const note = await getNote<unknown>(sb, id);
      const parsed = payloadSchema.safeParse(note.payload);
      if (!parsed.success) throw new Error("Dữ liệu bài đã lưu không hợp lệ.");
      setSession({ id, payload: parsed.data });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-6">
      {!session && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="drill-count">Số câu</Label>
              <NativeSelect id="drill-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {DRILL_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n} câu
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drill-source">Lấy từ để luyện</Label>
              <NativeSelect id="drill-source" value={source} onChange={(e) => setSource(e.target.value as DrillSource)}>
                {DRILL_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {DRILL_SOURCE_LABEL[s]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {source === "tag" && (
              <div className="space-y-1.5">
                <Label htmlFor="drill-tag">Nhãn</Label>
                <NativeSelect id="drill-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                  {tags.length === 0 && <option value="">(chưa có nhãn)</option>}
                  {tags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            AI viết {count} câu tiếng Việt, mỗi câu nhắm tới một cụm của từ đã chọn. Bạn gõ câu tiếng Trung (hoặc dùng bàn phím
            giọng nói của điện thoại) rồi AI chấm và chỉ ra chỗ “dịch từng chữ”.
          </p>
          <Button onClick={start} disabled={busy || (source === "tag" && !tag)}>
            {busy && <Loader2Icon className="animate-spin" />}
            Tạo {count} câu luyện dịch
          </Button>
        </div>
      )}

      {busy && <AiWorking>AI đang viết câu luyện…</AiWorking>}
      {session && (
        <DrillSession
          key={session.id ?? "new"}
          noteId={session.id}
          initial={session.payload}
          onClose={() => setSession(null)}
        />
      )}

      <SavedNotes
        kind="drill"
        version={version}
        displayTitle={displayDrillTitle}
        activeId={session?.id}
        onOpen={open}
        onDeleted={(id) => session?.id === id && setSession(null)}
      />
    </div>
  );
}

function DrillSession({
  noteId,
  initial,
  onClose,
}: {
  noteId: string | null;
  initial: DrillPayload;
  onClose: () => void;
}) {
  const sb = useSupabase();
  const [payload, setPayload] = useState(initial);
  const firstOpen = initial.grades.findIndex((g) => g === null);
  const [index, setIndex] = useState(firstOpen === -1 ? 0 : firstOpen);
  const [draft, setDraft] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [showVocab, setShowVocab] = useState(false);
  const [grading, setGrading] = useState(false);

  const item = payload.items[index];
  const grade = payload.grades[index];
  const graded = payload.grades.filter(Boolean) as GradeResult[];
  const allDone = graded.length === payload.items.length;
  const average = graded.length ? Math.round(graded.reduce((n, g) => n + g.score, 0) / graded.length) : 0;

  function go(i: number) {
    setIndex(i);
    setDraft("");
    setShowHint(false);
    setShowVocab(false);
  }

  async function submit() {
    const answer = draft.trim();
    if (!answer) return;
    setGrading(true);
    try {
      const { result } = await callAI<{ result: GradeResult }>("/api/ai/grade", {
        vi: item.vi,
        target: item.target,
        answer,
      });
      const next: DrillPayload = {
        ...payload,
        answers: payload.answers.map((a, i) => (i === index ? answer : a)),
        grades: payload.grades.map((g, i) => (i === index ? result : g)),
      };
      setPayload(next);
      if (noteId) await updateNotePayload(sb, noteId, next).catch(() => toast.warning("Chưa lưu được kết quả chấm."));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setGrading(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" aria-label="Tiến độ">
          {payload.items.map((_, i) => {
            const g = payload.grades[i];
            return (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Câu ${i + 1}`}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full border text-xs font-medium",
                  i === index && "ring-primary ring-2",
                  g && (g.score >= 80 ? "bg-emerald-500/15" : g.score >= 50 ? "bg-amber-500/15" : "bg-red-500/15"),
                )}
              >
                {g ? g.score : i + 1}
              </button>
            );
          })}
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Bài mới
        </Button>
      </div>

      <div className="bg-card space-y-4 rounded-2xl border p-5">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          Câu {index + 1}/{payload.items.length} · dịch sang tiếng Trung
        </p>
        <p className="text-xl font-semibold">{item.vi}</p>
        {!grade && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {item.hint && !showHint && (
                <Button variant="ghost" size="sm" onClick={() => setShowHint(true)}>
                  <EyeIcon /> Xem gợi ý
                </Button>
              )}
              {item.vocab.length > 0 && !showVocab && (
                <Button variant="ghost" size="sm" onClick={() => setShowVocab(true)}>
                  <BookOpenIcon /> Từ vựng gợi ý ({item.vocab.length})
                </Button>
              )}
            </div>
            {showHint && item.hint && <p className="text-muted-foreground text-sm">💡 {item.hint}</p>}
            {showVocab && <VocabList vocab={item.vocab} />}
          </div>
        )}

        {!grade ? (
          <div className="space-y-2">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
              }}
              placeholder="Gõ câu tiếng Trung…"
              lang="zh"
              className="font-han min-h-24 text-lg md:text-lg"
              disabled={grading}
            />
            <Button onClick={submit} disabled={grading || !draft.trim()} className="w-full sm:w-auto">
              {grading && <Loader2Icon className="animate-spin" />}
              Chấm điểm
            </Button>
          </div>
        ) : (
          <GradeView answer={payload.answers[index] ?? ""} item={item} grade={grade} />
        )}
      </div>

      <div className="flex justify-between gap-2">
        <Button variant="outline" onClick={() => go(index - 1)} disabled={index === 0}>
          <ChevronLeftIcon /> Câu trước
        </Button>
        <Button variant="outline" onClick={() => go(index + 1)} disabled={index === payload.items.length - 1}>
          Câu sau <ChevronRightIcon />
        </Button>
      </div>

      {allDone && (
        <p className="rounded-xl bg-emerald-500/10 p-4 text-center">
          Xong bài! Điểm trung bình <strong>{average}</strong>/100.
        </p>
      )}
    </section>
  );
}

const VERDICT_STYLE: Record<GradeResult["verdict"], string> = {
  natural: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
  understandable: "bg-amber-500/15 text-amber-800 dark:text-amber-200",
  wrong: "bg-red-500/15 text-red-800 dark:text-red-200",
};

function VocabList({ vocab }: { vocab: DrillPayload["items"][number]["vocab"] }) {
  return (
    <ul className="bg-muted/50 grid gap-x-4 gap-y-1 rounded-lg p-3 text-sm sm:grid-cols-2">
      {vocab.map((v) => (
        <li key={v.zh}>
          <span className="text-muted-foreground">{v.vi}</span> →{" "}
          <button type="button" onClick={() => speak(v.zh)} lang="zh" className="font-han text-base">
            {v.zh}
          </button>{" "}
          <span className="text-primary text-xs">{v.py}</span>
        </li>
      ))}
    </ul>
  );
}

function GradeView({
  answer,
  item,
  grade,
}: {
  answer: string;
  item: DrillPayload["items"][number];
  grade: GradeResult;
}) {
  const target = item.target;
  const toLearn: LibraryItem[] = [
    ...grade.chunks_to_learn.filter((c) => c.zh.trim()),
    ...item.vocab.filter((v) => !grade.chunks_to_learn.some((c) => c.zh === v.zh)),
  ];
  const library = useLibraryTerms(toLearn.map((c) => c.zh));
  return (
    <div className="space-y-4 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-3xl font-bold tabular-nums">{grade.score}</span>
        <Badge className={VERDICT_STYLE[grade.verdict]} variant="outline">
          {VERDICT_LABEL[grade.verdict]}
        </Badge>
        <span className="text-muted-foreground text-sm">
          Cụm mục tiêu:{" "}
          <span lang="zh" className="font-han text-foreground">
            {target}
          </span>
        </span>
      </div>

      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-muted-foreground text-xs">Bạn viết</dt>
          <dd lang="zh" className="font-han text-base">
            {answer}
          </dd>
        </div>
        {grade.corrected && grade.corrected !== answer && (
          <div>
            <dt className="text-muted-foreground text-xs">Sửa lại (giữ ý của bạn)</dt>
            <dd lang="zh" className="font-han text-base">
              {grade.corrected}
            </dd>
          </div>
        )}
        {grade.natural.length > 0 && (
          <div>
            <dt className="text-muted-foreground text-xs">Người bản xứ nói</dt>
            {grade.natural.map((n, i) => (
              <dd key={i} className="mt-1 flex items-start gap-1.5">
                <button type="button" onClick={() => speak(n.zh)} className="min-w-0 text-left">
                  <span lang="zh" className="font-han block text-base leading-snug">
                    {n.zh}
                  </span>
                  <span className="text-primary mt-0.5 block text-xs leading-snug">{n.py || toPinyin(n.zh)}</span>
                </button>
                <Volume2Icon className="text-muted-foreground mt-1 size-4 shrink-0" />
              </dd>
            ))}
          </div>
        )}
        {grade.issues.length > 0 && (
          <div>
            <dt className="text-muted-foreground text-xs">Lỗi cần chú ý</dt>
            <dd>
              <ul className="list-disc space-y-1 pl-5">
                {grade.issues.map((issue, i) => (
                  <li key={i}>{issue}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>

      {item.hint && <p className="text-muted-foreground text-sm">💡 {item.hint}</p>}

      {toLearn.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Từ và cụm nên học</h4>
            <AddAllToLibraryButton items={toLearn} has={library.has} onAdded={library.markAdded} />
          </div>
          <ul className="divide-y rounded-lg border">
            {toLearn.map((c) => (
              <li key={c.zh} className="flex items-center gap-3 px-3 py-2">
                <button type="button" onClick={() => speak(c.zh)} className="min-w-0 flex-1 text-left">
                  <span lang="zh" className="font-han text-lg">
                    {c.zh}
                  </span>{" "}
                  <span className="text-primary text-sm">{c.py}</span>
                  <span className="block text-sm">{c.vi}</span>
                </button>
                <AddToLibraryButton
                  zh={c.zh}
                  py={c.py}
                  vi={c.vi}
                  inLibrary={library.has(c.zh)}
                  onAdded={library.markAdded}
                  size="icon-sm"
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
