"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FlameIcon, TimerIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSupabase } from "@/hooks/use-supabase";
import { saveReview, type ReviewItem } from "@/lib/db/review";
import { recordConfusions } from "@/lib/db/write";
import { errorMessage } from "@/lib/errors";
import type { StudySettings } from "@/lib/settings";
import { startOfStudyDay } from "@/lib/srs/day";
import { Rating, type Scheduler } from "@/lib/srs/scheduler";
import { chooseOptions, confusedPairs } from "@/lib/write/exercise";
import { cn } from "@/lib/utils";

export const SPRINT_SECONDS = 60;

type DayScore = { score: number; bestStreak: number };

/** Today's sprint totals, kept on this device only (a per-viewer convenience). */
function dayKey() {
  return `clavis-sprint-${startOfStudyDay(new Date()).toISOString().slice(0, 10)}`;
}
function readDay(): DayScore {
  try {
    const raw = localStorage.getItem(dayKey());
    return raw ? (JSON.parse(raw) as DayScore) : { score: 0, bestStreak: 0 };
  } catch {
    return { score: 0, bestStreak: 0 };
  }
}
function writeDay(d: DayScore) {
  try {
    localStorage.setItem(dayKey(), JSON.stringify(d));
  } catch {
    /* private mode: the total just isn't kept */
  }
}

/**
 * PLAN §11.4 "Chạy nhanh 60 giây": only "Chọn chữ", one answer per card. The first answer of each
 * card is saved to FSRS (right = Good, wrong = Again), so a card is never rated twice.
 */
export function SprintSession({
  items,
  scheduler,
  settings,
  onExit,
}: {
  items: ReviewItem[];
  scheduler: Scheduler;
  settings: StudySettings;
  onExit: () => void;
}) {
  const sb = useSupabase();
  const cards = useMemo(() => [...new Map(items.map((i) => [i.id, i])).values()], [items]);
  const [started, setStarted] = useState(false);
  const [left, setLeft] = useState(SPRINT_SECONDS);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [day, setDay] = useState<DayScore>({ score: 0, bestStreak: 0 });
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const card = cards[index] ?? null;
  const finished = started && (left <= 0 || !card);
  const options = useMemo(() => (card ? chooseOptions(card.words.term) : []), [card]);

  useEffect(() => {
    if (!started || finished) return;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [started, finished]);

  const saved = useRef(false);
  useEffect(() => {
    if (!finished || saved.current) return;
    saved.current = true;
    const before = readDay();
    const next = { score: before.score + score, bestStreak: Math.max(before.bestStreak, best) };
    writeDay(next);
    setDay(next);
  }, [finished, score, best]);

  function answer(option: string) {
    if (!card || picked || finished) return;
    const right = option === card.words.term;
    setPicked(option);
    const now = new Date();
    const grade = right ? Rating.Good : Rating.Again;
    const outcome = scheduler.review(card.fsrs, grade, now);
    writes.current = writes.current
      .then(() => saveReview(sb, scheduler, { item: card, grade, outcome, durationMs: 0, now, settings }))
      .then(() => (right ? undefined : recordConfusions(sb, card.word_id, confusedPairs(card.words.term, option), now)))
      .catch((e) => toast.error(`Không lưu được: ${errorMessage(e)}`));
    if (right) {
      setScore((s) => s + 1);
      setStreak((s) => {
        setBest((b) => Math.max(b, s + 1));
        return s + 1;
      });
    } else setStreak(0);
    setTimeout(
      () => {
        setPicked(null);
        setIndex((i) => i + 1);
      },
      right ? 350 : 1100,
    );
  }

  if (!started) {
    return (
      <div className="space-y-4 rounded-2xl border p-6 text-center">
        <TimerIcon className="text-primary mx-auto size-10" />
        <p className="font-medium">Chạy nhanh {SPRINT_SECONDS} giây</p>
        <p className="text-muted-foreground text-sm">
          Chọn chữ đúng thật nhanh. Mỗi thẻ chỉ một lần trả lời và được ghi vào lịch ôn ({cards.length} thẻ sẵn sàng).
        </p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={onExit}>
            Quay lại
          </Button>
          <Button onClick={() => setStarted(true)} disabled={!cards.length}>
            Bắt đầu
          </Button>
        </div>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="space-y-4 rounded-2xl border p-6 text-center">
        <p className="text-muted-foreground text-sm">{left <= 0 ? "Hết giờ!" : "Hết thẻ!"}</p>
        <p className="text-4xl font-semibold tabular-nums">{score} điểm</p>
        <p className="text-muted-foreground text-sm">
          Chuỗi đúng dài nhất: {best} · Hôm nay: {day.score} điểm, chuỗi tốt nhất {day.bestStreak}
        </p>
        <Button onClick={() => void writes.current.then(onExit)}>Xong</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 rounded-2xl border p-4 md:p-6">
      <div className="flex items-center gap-3 text-sm">
        <span className={cn("font-medium tabular-nums", left <= 10 && "text-destructive")}>
          <TimerIcon className="mr-1 inline size-4" />
          {left}s
        </span>
        <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
          <div className="bg-primary h-full transition-[width]" style={{ width: `${(left / SPRINT_SECONDS) * 100}%` }} />
        </div>
        <span className="tabular-nums">{score} điểm</span>
        <span className="text-muted-foreground flex items-center tabular-nums">
          <FlameIcon className="mr-0.5 size-4" />
          {streak}
        </span>
      </div>
      <div className="space-y-1 text-center">
        <p className="text-xl font-medium">{card.words.meaning_vi || (card.words.extra?.gloss_en as string) || "—"}</p>
        {settings.writeShowPinyin && card.words.reading && <p className="text-muted-foreground">{card.words.reading}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {options.map((o) => {
          const isAnswer = o === card.words.term;
          return (
            <button
              key={o}
              type="button"
              onClick={() => answer(o)}
              disabled={!!picked}
              className={cn(
                "font-han flex min-h-20 items-center justify-center rounded-xl border text-3xl",
                picked && isAnswer && "border-primary bg-primary/10 text-primary",
                picked === o && !isAnswer && "border-destructive bg-destructive/10 text-destructive",
                !picked && "hover:bg-muted active:bg-muted",
              )}
              lang="zh"
            >
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}
