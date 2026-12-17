"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FlagIcon, PartyPopperIcon, TimerIcon, Volume2Icon, ZapIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HandwriteQuiz } from "@/components/write/handwrite-quiz";
import { hasStrokeData } from "@/components/write/hanzi-data";
import { StrokeAnimation } from "@/components/write/stroke-animation";
import { useSupabase } from "@/hooks/use-supabase";
import { saveReview, type ReviewItem } from "@/lib/db/review";
import { loadConfusionWords, loadWriteSession, recordConfusions, type ConfusionWord } from "@/lib/db/write";
import { errorMessage } from "@/lib/errors";
import { loadStudySettings, type StudySettings } from "@/lib/settings";
import { speak } from "@/lib/speech";
import { requeue } from "@/lib/srs/queue";
import { GRADES, Rating, Scheduler, type Grade, type IntervalPreview } from "@/lib/srs/scheduler";
import {
  WRITE_MODE_LABEL,
  autoGrade,
  confusedPairs,
  writeModeFor,
  type WriteMode,
} from "@/lib/write/exercise";
import { cn } from "@/lib/utils";
import { ConfusionSession } from "./confusion-session";
import { AssembleExercise, ChooseExercise, TypeExercise, type ExerciseResult } from "./exercises";
import { SprintSession } from "./sprint-session";

const GRADE_UI: Record<Grade, { label: string; className: string }> = {
  [Rating.Again]: { label: "Quên", className: "border-red-500/40 text-red-700 dark:text-red-300" },
  [Rating.Hard]: { label: "Khó", className: "border-amber-500/40 text-amber-700 dark:text-amber-300" },
  [Rating.Good]: { label: "Nhớ", className: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" },
  [Rating.Easy]: { label: "Dễ", className: "border-sky-500/40 text-sky-700 dark:text-sky-300" },
};

type View = "main" | "sprint" | "confusions";
type Pair = { right: string; wrong: string };

/** PLAN §11.4–11.5: the Luyện chữ page (own queue of `write` cards). */
export function WriteSession() {
  const sb = useSupabase();
  const [settings, setSettings] = useState<StudySettings | null>(null);
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [queue, setQueue] = useState<ReviewItem[] | null>(null);
  const [doneBefore, setDoneBefore] = useState(0);
  const [done, setDone] = useState(0);
  const [view, setView] = useState<View>("main");
  const [confusionWords, setConfusionWords] = useState<ConfusionWord[]>([]);

  const load = useCallback(async () => {
    try {
      const s = await loadStudySettings(sb);
      const sched = await Scheduler.create(s.retention, s.fsrsWeights);
      const [data, confusions] = await Promise.all([
        loadWriteSession(sb, s, new Date(), { createWith: sched }),
        loadConfusionWords(sb).catch(() => []),
      ]);
      setSettings(s);
      setScheduler(sched);
      setDoneBefore(data.writeDoneToday);
      setDone(0);
      setQueue(data.queue);
      setConfusionWords(confusions);
    } catch (e) {
      toast.error(`Không tải được thẻ Luyện chữ: ${errorMessage(e)}`);
      setQueue([]);
    }
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void load();
  }, [load]);

  if (queue === null || !settings || !scheduler) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (view === "sprint") {
    return (
      <SprintSession
        items={queue}
        scheduler={scheduler}
        settings={settings}
        onExit={() => {
          setView("main");
          void load();
        }}
      />
    );
  }
  if (view === "confusions") {
    return (
      <ConfusionSession
        words={confusionWords}
        onExit={() => {
          setView("main");
          void load();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">
          Còn <span className="text-foreground font-medium tabular-nums">{queue.length}</span> thẻ · đã luyện{" "}
          <span className="tabular-nums">{doneBefore + done}</span> hôm nay
        </span>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setView("sprint")} disabled={queue.length === 0}>
            <TimerIcon /> Chạy nhanh 60 giây
          </Button>
          {confusionWords.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setView("confusions")}>
              <ZapIcon /> Chữ hay nhầm ({confusionWords.length})
            </Button>
          )}
        </div>
      </div>
      {queue.length === 0 ? (
        <div className="space-y-3 rounded-2xl border p-8 text-center">
          <PartyPopperIcon className="text-primary mx-auto size-10" />
          <p className="font-medium">Hết thẻ Luyện chữ hôm nay.</p>
          <p className="text-muted-foreground text-sm">
            Đổi số từ mới/ngày, cấp bắt đầu hoặc thứ tự trong{" "}
            <Link href="/settings" className="underline underline-offset-2">
              Cài đặt
            </Link>
            .
          </p>
        </div>
      ) : (
        <WriteCard
          key={`${queue[0].id}:${done}`}
          item={queue[0]}
          scheduler={scheduler}
          settings={settings}
          onRated={(updated, grade, due, now) => {
            setQueue((q) => (q ? requeue(q.slice(1), updated, grade, due, now) : q));
            setDone((d) => d + 1);
          }}
        />
      )}
    </div>
  );
}

/** One write card: prompt → exercise (by stability) → result with auto grade (changeable) → save. */
function WriteCard({
  item,
  scheduler,
  settings,
  onRated,
}: {
  item: ReviewItem;
  scheduler: Scheduler;
  settings: StudySettings;
  onRated: (updated: ReviewItem, grade: Grade, due: Date, now: Date) => void;
}) {
  const sb = useSupabase();
  const word = item.words;
  const [mode, setMode] = useState<WriteMode | null>(null);
  const [result, setResult] = useState<(ExerciseResult & { ms: number }) | null>(null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [previews, setPreviews] = useState<IntervalPreview[]>([]);
  const [saving, setSaving] = useState(false);
  const shownAt = useRef(0);
  const pairs = useRef<Pair[]>([]);

  useEffect(() => {
    let cancelled = false;
    const wanted = writeModeFor(item.fsrs, true);
    // "Viết tay" needs stroke data for every character; otherwise type it (PLAN §11.4).
    void (wanted === "handwrite" ? hasStrokeData(word.term) : Promise.resolve(true)).then((ok) => {
      if (cancelled) return;
      setMode(ok ? wanted : "type");
      shownAt.current = performance.now();
    });
    return () => {
      cancelled = true;
    };
  }, [item.fsrs, word.term]);

  const finish = useCallback(
    (r: ExerciseResult) => {
      if (result) return;
      const ms = performance.now() - shownAt.current;
      const g = autoGrade({ ...r, ms });
      setResult({ ...r, ms });
      setGrade(g);
      setPreviews(scheduler.preview(item.fsrs, new Date()));
      speak(word.term);
    },
    [result, scheduler, item.fsrs, word.term],
  );

  const onWrong = useCallback(
    (picked: string, position?: number) => {
      const chars = [...word.term];
      const found = position !== undefined ? [{ right: chars[position], wrong: picked }] : confusedPairs(word.term, picked);
      pairs.current.push(...found.filter((p) => p.right && p.wrong && p.right !== p.wrong));
    },
    [word.term],
  );

  const next = useCallback(async () => {
    if (!result || grade === null || saving) return;
    setSaving(true);
    const now = new Date();
    try {
      const outcome = scheduler.review(item.fsrs, grade, now);
      await saveReview(sb, scheduler, {
        item,
        grade,
        outcome,
        durationMs: Math.min(result.ms, 10 * 60_000),
        now,
        settings,
      });
      if (pairs.current.length) void recordConfusions(sb, word.id, pairs.current, now).catch(() => undefined);
      onRated({ ...item, fsrs: outcome.card, due: outcome.due.toISOString() }, grade, outcome.due, now);
    } catch (e) {
      toast.error(`Không lưu được: ${errorMessage(e)}`);
      setSaving(false);
    }
  }, [result, grade, saving, scheduler, item, sb, settings, word.id, onRated]);

  // Keyboard: 1–4 pick the answer (Chọn chữ) or change the grade; Enter → next card.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (result) {
        if (e.key === "Enter") {
          e.preventDefault();
          void next();
        } else if (["1", "2", "3", "4"].includes(e.key)) setGrade(Number(e.key) as Grade);
        return;
      }
      if (mode === "choose" && ["1", "2", "3", "4"].includes(e.key)) {
        const buttons = document.querySelectorAll<HTMLButtonElement>('[aria-label="Chọn chữ đúng"] button');
        buttons[Number(e.key) - 1]?.click();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, mode, next]);

  const meaning = word.meaning_vi || (word.extra?.gloss_en as string | undefined) || null;
  const hanViet = (word.extra?.han_viet as string | undefined) ?? null;

  return (
    <div className="space-y-5 rounded-2xl border p-4 md:p-6">
      <div className="flex items-center gap-2">
        {mode && <Badge variant="secondary">{WRITE_MODE_LABEL[mode]}</Badge>}
        {word.pos && <span className="text-muted-foreground text-xs">{word.pos}</span>}
      </div>

      <div className="space-y-1 text-center">
        <p className="text-xl font-medium md:text-2xl">{meaning ?? "(chưa có nghĩa)"}</p>
        {(settings.writeShowPinyin || !meaning) && word.reading && (
          <p className="text-muted-foreground">{word.reading}</p>
        )}
      </div>

      {!result && mode === "choose" && <ChooseExercise term={word.term} onWrong={onWrong} onDone={finish} />}
      {!result && mode === "assemble" && <AssembleExercise term={word.term} onWrong={onWrong} onDone={finish} />}
      {!result && mode === "type" && (
        <TypeExercise term={word.term} reading={word.reading} onWrong={onWrong} onDone={finish} />
      )}
      {!result && mode === "handwrite" && (
        <HandwriteQuiz term={word.term} onDone={(r) => finish({ ...r, gaveUp: false })} />
      )}
      {!result && mode && mode !== "type" && (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={() => finish({ mistakes: 0, usedHint: false, gaveUp: true })}>
            <FlagIcon /> Chịu
          </Button>
        </div>
      )}
      {!mode && <Skeleton className="mx-auto h-40 w-full max-w-sm" />}

      {result && (
        <div className="space-y-4">
          <div className="space-y-1 text-center">
            <p className="font-han text-5xl" lang="zh">
              {word.term}
            </p>
            <p className="text-muted-foreground">
              {word.reading}
              {hanViet && <span className="ml-2 uppercase">· {hanViet}</span>}
              <Button variant="ghost" size="icon" onClick={() => speak(word.term)} aria-label="Nghe phát âm">
                <Volume2Icon />
              </Button>
            </p>
            {result.gaveUp && <p className="text-destructive text-sm">Đã bấm Chịu</p>}
            {!result.gaveUp && result.mistakes > 0 && (
              <p className="text-muted-foreground text-sm">Sai {result.mistakes} lần{result.usedHint && " · có dùng gợi ý"}</p>
            )}
          </div>
          <StrokeAnimation key={word.term} term={word.term} />
          <div className="space-y-2">
            <p className="text-muted-foreground text-center text-xs">Điểm tự chấm — bấm để đổi trước khi sang thẻ sau</p>
            <div className="grid grid-cols-4 gap-2">
              {GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGrade(g)}
                  aria-pressed={grade === g}
                  className={cn(
                    "flex min-h-14 flex-col items-center justify-center rounded-xl border text-sm font-medium",
                    GRADE_UI[g].className,
                    grade === g ? "bg-muted ring-ring/50 ring-3" : "opacity-60",
                  )}
                >
                  {GRADE_UI[g].label}
                  <span className="text-muted-foreground text-xs font-normal">
                    {previews.find((p) => p.grade === g)?.label}
                  </span>
                </button>
              ))}
            </div>
            <Button className="w-full" onClick={() => void next()} disabled={saving}>
              Tiếp
            </Button>
          </div>
        </div>
      )}

    </div>
  );
}
