"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckIcon, PartyPopperIcon, Undo2Icon, Volume2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { useSupabase } from "@/hooks/use-supabase";
import {
  loadReviewSession,
  revertReview,
  saveReview,
  type ReviewItem,
  type SavedReview,
} from "@/lib/db/review";
import type { CardType, WordContext } from "@/lib/db/types";
import { errorMessage } from "@/lib/errors";
import { normalizeTerm } from "@/lib/lang/zh";
import { loadStudySettings, type StudySettings } from "@/lib/settings";
import { speak } from "@/lib/speech";
import { clozeExamples, pickContext, sameHan, splitOnTerm, usableChunks } from "@/lib/srs/context-cards";
import {
  enqueueReview,
  isNetworkError,
  loadSnapshot,
  markSnapshotReviewed,
  removeQueuedReview,
  saveSnapshot,
} from "@/lib/offline/review-store";
import { requeue } from "@/lib/srs/queue";
import { GRADES, Rating, Scheduler, State, type Grade, type IntervalPreview } from "@/lib/srs/scheduler";
import { cn } from "@/lib/utils";

/** Saved on the server, or queued offline (IndexedDB) to sync later. */
type SaveResult = SavedReview | { queuedId: string } | null;

type HistoryEntry = {
  queueBefore: ReviewItem[];
  doneBefore: number;
  item: ReviewItem;
  saved: Promise<SaveResult>;
};

const CARD_LABEL: Record<CardType, string> = {
  recognize: "Nhận diện",
  recall: "Nhớ lại",
  cloze: "Điền vào câu",
  chunk: "Nói cụm",
  listen: "Nghe",
  write: "Luyện chữ", // never in this queue (own page, PLAN §11.5)
};

const GRADE_UI: Record<Grade, { label: string; className: string }> = {
  [Rating.Again]: { label: "Quên", className: "border-red-500/40 text-red-700 dark:text-red-300" },
  [Rating.Hard]: { label: "Khó", className: "border-amber-500/40 text-amber-700 dark:text-amber-300" },
  [Rating.Good]: { label: "Nhớ", className: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" },
  [Rating.Easy]: { label: "Dễ", className: "border-sky-500/40 text-sky-700 dark:text-sky-300" },
};

export function ReviewSession() {
  const sb = useSupabase();
  const { enqueue: enqueueEnrich } = useEnrichQueue();
  const enqueueRef = useRef(enqueueEnrich);
  useEffect(() => {
    enqueueRef.current = enqueueEnrich;
  }, [enqueueEnrich]);
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [settings, setSettings] = useState<StudySettings | null>(null);
  const [queue, setQueue] = useState<ReviewItem[] | null>(null);
  const [contexts, setContexts] = useState<Map<string, WordContext[]>>(new Map());
  const [done, setDone] = useState(0);
  const [doneBefore, setDoneBefore] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [answer, setAnswer] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [previews, setPreviews] = useState<IntervalPreview[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [busy, setBusy] = useState(false);
  /** Set when the session comes from the offline snapshot. */
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const shownAt = useRef(0);
  /** Serialises DB writes so an undo never races the save it reverts. */
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings = await loadStudySettings(sb);
        const sched = await Scheduler.create(settings.retention, settings.fsrsWeights);
        // Pulls today's HSK roadmap words into the library when own new words run out (PLAN §10.6).
        const data = await loadReviewSession(sb, settings, new Date(), { promoteWith: sched });
        // PLAN §10.7: HSK words get AI enrichment only once they are actually studied.
        if (settings.autoEnrich) {
          const ids = data.queue.filter((q) => q.words.hsk_level && !q.words.enriched).map((q) => q.word_id);
          if (ids.length > 0) enqueueRef.current([...new Set(ids)]);
        }
        if (cancelled) return;
        setSettings(settings);
        setScheduler(sched);
        setContexts(data.contexts);
        setDoneBefore(data.reviewsDoneToday);
        setQueue(data.queue);
        void saveSnapshot(settings, data);
      } catch (e) {
        // Offline (or Supabase unreachable): fall back to the last snapshot.
        const snap = isNetworkError(e) ? await loadSnapshot() : null;
        if (cancelled) return;
        if (snap) {
          setSettings(snap.settings);
          setScheduler(await Scheduler.create(snap.settings.retention, snap.settings.fsrsWeights));
          setContexts(snap.contexts);
          setDoneBefore(snap.reviewsDoneToday);
          setQueue(snap.queue);
          setOfflineSince(snap.savedAt);
          return;
        }
        toast.error(`Không tải được thẻ: ${errorMessage(e)}`);
        setQueue([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sb]);

  const current = queue?.[0] ?? null;

  // Reset per-card UI whenever a new card comes up; speak where the card needs it.
  const currentType = current?.card_type;
  const currentTerm = current?.words.term;
  useEffect(() => {
    shownAt.current = performance.now();
    if (!currentTerm) return;
    if (currentType === "listen" || (currentType === "recognize" && settings?.autoSpeak)) speak(currentTerm);
  }, [current?.id, done, currentType, currentTerm, settings?.autoSpeak]);

  const flip = useCallback(() => {
    if (!current || !scheduler || flipped) return;
    setPreviews(scheduler.preview(current.fsrs, new Date()));
    setFlipped(true);
    if (current.card_type === "recall") speak(current.words.term);
    if (current.card_type === "cloze" || current.card_type === "chunk") {
      const ctx = contexts.get(current.word_id) ?? [];
      const list = current.card_type === "cloze" ? clozeExamples(current.words.term, ctx) : usableChunks(ctx);
      const picked = pickContext(list, current.fsrs.reps);
      if (picked) speak(picked.text);
    }
  }, [current, scheduler, flipped, contexts]);

  const rate = useCallback(
    (grade: Grade) => {
      if (!current || !scheduler || !settings || !queue || !flipped) return;
      const now = new Date();
      const outcome = scheduler.review(current.fsrs, grade, now);
      const updated: ReviewItem = { ...current, fsrs: outcome.card, due: outcome.due.toISOString() };
      const nextQueue = requeue(queue.slice(1), updated, grade, outcome.due, now);
      const durationMs = Math.min(performance.now() - shownAt.current, 10 * 60_000);

      const queueOffline = async (): Promise<SaveResult> => {
        const queuedId = `${current.id}:${now.getTime()}`;
        await enqueueReview({
          id: queuedId,
          item: current,
          grade,
          outcome: { ...outcome, due: outcome.due.toISOString() },
          durationMs,
          now: now.toISOString(),
          settings,
        });
        return { queuedId };
      };
      const saved = (writes.current = writes.current.then(async (): Promise<SaveResult> => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) return queueOffline();
        try {
          const result = await saveReview(sb, scheduler, { item: current, grade, outcome, durationMs, now, settings });
          void markSnapshotReviewed(current.id);
          return result;
        } catch (e) {
          if (isNetworkError(e)) return queueOffline();
          toast.error(`Không lưu được lượt ôn: ${errorMessage(e)}`);
          return null;
        }
      })) as Promise<SaveResult>;

      setHistory((h) => [...h.slice(-49), { queueBefore: queue, doneBefore: done, item: current, saved }]);
      setQueue(nextQueue);
      setDone((d) => d + 1);
      setFlipped(false);
      setAnswer("");
      setShowHint(false);
    },
    [current, scheduler, settings, queue, flipped, done, sb],
  );

  const undo = useCallback(async () => {
    const last = history.at(-1);
    if (!last || busy) return;
    setBusy(true);
    setHistory((h) => h.slice(0, -1));
    setQueue(last.queueBefore);
    setDone(last.doneBefore);
    setFlipped(false);
    setAnswer("");
    setShowHint(false);
    try {
      const saved = await last.saved;
      if (saved && "queuedId" in saved) {
        await removeQueuedReview(saved.queuedId);
      } else if (saved) {
        const revert = revertReview(sb, {
          cardId: last.item.id,
          prevFsrs: last.item.fsrs,
          prevDue: last.item.due,
          saved,
        });
        writes.current = revert.catch(() => undefined);
        await revert;
      }
    } catch (e) {
      toast.error(`Hoàn tác thất bại: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  }, [history, busy, sb]);

  // Keyboard: Space/Enter flip · 1–4 rate · Z undo.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (typing) {
        if (e.key === "Enter" && !flipped) {
          e.preventDefault();
          flip();
        }
        return;
      }
      if ((e.key === " " || e.key === "Enter") && !flipped) {
        e.preventDefault();
        flip();
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        rate(Number(e.key) as Grade);
      } else if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        void undo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flip, rate, undo, flipped]);

  if (queue === null) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (!current) {
    return (
      <div className="space-y-4 rounded-2xl border p-8 text-center">
        <PartyPopperIcon className="text-primary mx-auto size-10" />
        {done > 0 ? (
          <p className="text-lg font-semibold">Xong phần hôm nay! Bạn đã ôn {done} thẻ.</p>
        ) : (
          <p className="text-lg font-semibold">Không còn thẻ nào cần ôn hôm nay.</p>
        )}
        <p className="text-muted-foreground text-sm">
          Hôm nay: {doneBefore + done} lượt ôn. Muốn học thêm từ mới? Nạp thêm từ hoặc tăng số từ mới/ngày trong Cài
          đặt.
        </p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          {history.length > 0 && (
            <Button variant="outline" onClick={undo} disabled={busy}>
              <Undo2Icon /> Hoàn tác
            </Button>
          )}
          <Link href="/import" className={buttonVariants({ variant: "outline" })}>
            Nạp từ
          </Link>
          <Link href="/" className={buttonVariants()}>
            Về trang Hôm nay
          </Link>
        </div>
      </div>
    );
  }

  const newCount = queue.filter((q) => q.fsrs.state === State.New && q.card_type === "recognize").length;
  const word = current.words;
  const ctx = contexts.get(word.id) ?? [];

  return (
    <div className="space-y-4">
      {offlineSince && (
        <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-2 text-xs">
          Đang ôn offline với dữ liệu tải lúc{" "}
          {new Date(offlineSince).toLocaleString("vi-VN", { timeStyle: "short", dateStyle: "short" })}. Kết quả được lưu trên
          máy và tự đồng bộ khi có mạng.
        </p>
      )}
      <div className="flex items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          Còn <strong className="text-foreground">{queue.length}</strong> thẻ
          {newCount > 0 && <> · {newCount} từ mới</>} · đã ôn {done}
        </p>
        <Button variant="ghost" size="sm" onClick={undo} disabled={history.length === 0 || busy} title="Hoàn tác (Z)">
          <Undo2Icon /> Hoàn tác
        </Button>
      </div>

      <div className="bg-card flex min-h-80 flex-col rounded-2xl border p-5 shadow-sm md:p-8">
        <p className="text-muted-foreground mb-4 text-xs font-medium tracking-wide uppercase">
          {CARD_LABEL[current.card_type]}
          {current.fsrs.state === State.New && current.card_type === "recognize" && " · Từ mới"}
        </p>

        {current.card_type === "recognize" ? (
          <div className="flex flex-1 flex-col items-center gap-6">
            <TermDisplay term={word.term} />
            {flipped && <WordBack item={current} contexts={ctx} />}
          </div>
        ) : current.card_type === "cloze" ? (
          <ClozeCard item={current} contexts={ctx} flipped={flipped} />
        ) : current.card_type === "chunk" ? (
          <ChunkCard
            item={current}
            contexts={ctx}
            flipped={flipped}
            answer={answer}
            onAnswerChange={setAnswer}
          />
        ) : current.card_type === "listen" ? (
          <ListenCard item={current} contexts={ctx} flipped={flipped} />
        ) : (
          <div className="flex flex-1 flex-col items-center gap-6">
            <div className="space-y-3 text-center">
              <p className="text-2xl font-semibold">{word.meaning_vi || "(chưa có nghĩa)"}</p>
              {word.extra?.han_viet && (
                <div>
                  {showHint || flipped ? (
                    <p className="text-muted-foreground text-sm">Hán Việt: {String(word.extra.han_viet)}</p>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setShowHint(true)}>
                      Gợi ý Hán Việt
                    </Button>
                  )}
                </div>
              )}
            </div>
            {!flipped ? (
              <Input
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Gõ chữ Hán (không bắt buộc), Enter để lật"
                lang="zh"
                className="font-han max-w-xs text-center text-lg md:text-lg"
                autoComplete="off"
              />
            ) : (
              <>
                {answer.trim() && <AnswerCheck answer={answer} term={word.term} />}
                <TermDisplay term={word.term} />
                <WordBack item={current} contexts={ctx} hideTerm />
              </>
            )}
          </div>
        )}
      </div>

      {!flipped ? (
        <Button onClick={flip} className="h-12 w-full text-base md:h-11">
          Lật thẻ <kbd className="text-primary-foreground/70 ml-2 hidden text-xs md:inline">Space</kbd>
        </Button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {GRADES.map((g) => (
            <Button
              key={g}
              variant="outline"
              onClick={() => rate(g)}
              className={cn("flex h-14 flex-col gap-0 md:h-14", GRADE_UI[g].className)}
            >
              <span className="text-sm font-semibold">{GRADE_UI[g].label}</span>
              <span className="text-muted-foreground text-xs font-normal">
                {previews.find((p) => p.grade === g)?.label}
                <span className="ml-1 hidden md:inline">· {g}</span>
              </span>
            </Button>
          ))}
        </div>
      )}
      <p className="text-muted-foreground hidden text-center text-xs md:block">
        Phím tắt: Space lật thẻ · 1–4 chấm điểm · Z hoàn tác
      </p>
    </div>
  );
}

function TermDisplay({ term }: { term: string }) {
  return (
    <div className="flex items-center gap-1">
      <p lang="zh" className="font-han text-6xl leading-tight md:text-7xl">
        {term}
      </p>
      <Button variant="ghost" size="icon" aria-label="Phát âm" onClick={() => speak(term)}>
        <Volume2Icon className="size-5" />
      </Button>
    </div>
  );
}

function AnswerCheck({ answer, term, loose }: { answer: string; term: string; loose?: boolean }) {
  const correct = loose ? sameHan(answer, term) : normalizeTerm(answer) === term;
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium",
        correct ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300",
      )}
    >
      {correct ? <CheckIcon className="size-4" /> : <XIcon className="size-4" />}
      {correct ? "Chính xác" : <>Bạn gõ: <span lang="zh" className="font-han">{answer.trim()}</span></>}
    </p>
  );
}

function WordBack({ item, contexts, hideTerm }: { item: ReviewItem; contexts: WordContext[]; hideTerm?: boolean }) {
  const word = item.words;
  const chunks = contexts.filter((c) => c.kind === "chunk");
  const examples = contexts.filter((c) => c.kind === "example");
  return (
    <div className="w-full space-y-4 border-t pt-5 text-center">
      <div className="space-y-1">
        <p className="text-primary text-xl">{word.reading}</p>
        {word.extra?.han_viet && !hideTerm && (
          <p className="text-muted-foreground text-sm uppercase">{String(word.extra.han_viet)}</p>
        )}
        {!hideTerm && <p className="text-lg">{word.meaning_vi}</p>}
        {word.pos && <p className="text-muted-foreground text-xs">{word.pos}</p>}
      </div>
      {chunks.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-2">
          {chunks.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => speak(c.text)}
                className="bg-muted hover:bg-muted/70 rounded-lg px-3 py-1.5 text-left"
              >
                <span lang="zh" className="font-han block">
                  {c.text}
                </span>
                {c.reading && <span className="text-primary block text-xs">{c.reading}</span>}
                {c.translation_vi && <span className="text-muted-foreground block text-xs">{c.translation_vi}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {examples.length > 0 && (
        <ul className="space-y-2 text-left">
          {examples.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => speak(c.text)} className="w-full text-left">
                <span lang="zh" className="font-han block text-base">
                  {c.text}
                </span>
                {c.reading && <span className="text-muted-foreground block text-xs">{c.reading}</span>}
                {c.translation_vi && <span className="block text-sm">{c.translation_vi}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {word.note && <p className="text-muted-foreground bg-muted/50 rounded-lg p-2 text-sm">💡 {word.note}</p>}
    </div>
  );
}

function ClozeCard({ item, contexts, flipped }: { item: ReviewItem; contexts: WordContext[]; flipped: boolean }) {
  const word = item.words;
  const example = pickContext(clozeExamples(word.term, contexts), item.fsrs.reps);
  if (!example) return null;
  const parts = splitOnTerm(example.text, word.term);
  return (
    <div className="flex flex-1 flex-col items-center gap-6">
      <div className="space-y-3 text-center">
        <p lang="zh" className="font-han text-3xl leading-relaxed md:text-4xl">
          {parts.map((part, i) => (
            <span key={i}>
              {part}
              {i < parts.length - 1 &&
                (flipped ? (
                  <mark className="text-primary rounded bg-transparent px-0.5 font-semibold underline decoration-2 underline-offset-4">
                    {word.term}
                  </mark>
                ) : (
                  <span className="border-primary text-muted-foreground mx-1 inline-block min-w-12 border-b-2">&nbsp;</span>
                ))}
            </span>
          ))}
        </p>
        {example.translation_vi && <p className="text-muted-foreground">{example.translation_vi}</p>}
        {flipped && example.reading && <p className="text-muted-foreground text-sm">{example.reading}</p>}
      </div>
      {flipped && (
        <>
          <TermDisplay term={word.term} />
          <WordBack item={item} contexts={contexts} />
        </>
      )}
    </div>
  );
}

function ChunkCard({
  item,
  contexts,
  flipped,
  answer,
  onAnswerChange,
}: {
  item: ReviewItem;
  contexts: WordContext[];
  flipped: boolean;
  answer: string;
  onAnswerChange: (v: string) => void;
}) {
  const word = item.words;
  const chunk = pickContext(usableChunks(contexts), item.fsrs.reps);
  if (!chunk) return null;
  return (
    <div className="flex flex-1 flex-col items-center gap-6">
      <div className="space-y-2 text-center">
        <p className="text-2xl font-semibold">{chunk.translation_vi}</p>
        <p className="text-muted-foreground text-sm">Nói hoặc gõ cụm tiếng Trung (có dùng từ đang học)</p>
      </div>
      {!flipped ? (
        <Input
          value={answer}
          onChange={(e) => onAnswerChange(e.target.value)}
          placeholder="Gõ cụm (không bắt buộc), Enter để lật"
          lang="zh"
          className="font-han max-w-xs text-center text-lg md:text-lg"
          autoComplete="off"
        />
      ) : (
        <>
          {answer.trim() && <AnswerCheck answer={answer} term={chunk.text} loose />}
          <div className="flex items-center gap-1">
            <p lang="zh" className="font-han text-4xl leading-tight md:text-5xl">
              {chunk.text}
            </p>
            <Button variant="ghost" size="icon" aria-label="Phát âm" onClick={() => speak(chunk.text)}>
              <Volume2Icon className="size-5" />
            </Button>
          </div>
          {chunk.reading && <p className="text-primary -mt-4 text-lg">{chunk.reading}</p>}
          <div className="w-full border-t pt-4 text-center">
            <p>
              <span lang="zh" className="font-han text-xl">
                {word.term}
              </span>{" "}
              <span className="text-muted-foreground">{word.reading}</span>
            </p>
            <p className="text-sm">{word.meaning_vi}</p>
          </div>
        </>
      )}
    </div>
  );
}

function ListenCard({ item, contexts, flipped }: { item: ReviewItem; contexts: WordContext[]; flipped: boolean }) {
  const word = item.words;
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
  return (
    <div className="flex flex-1 flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex gap-2">
          <Button variant="outline" className="size-20 rounded-full" onClick={() => speak(word.term)} aria-label="Nghe lại">
            <Volume2Icon className="size-8" />
          </Button>
          <Button variant="ghost" className="self-end" size="sm" onClick={() => speak(word.term, 0.6)}>
            Chậm
          </Button>
        </div>
        <p className="text-muted-foreground text-sm">
          {canSpeak ? "Nghe và nhớ lại từ (chữ Hán, nghĩa), rồi lật thẻ." : `Trình duyệt không phát âm được — pinyin: ${word.reading ?? "?"}`}
        </p>
      </div>
      {flipped && (
        <>
          <p lang="zh" className="font-han text-6xl leading-tight md:text-7xl">
            {word.term}
          </p>
          <WordBack item={item} contexts={contexts} />
        </>
      )}
    </div>
  );
}
