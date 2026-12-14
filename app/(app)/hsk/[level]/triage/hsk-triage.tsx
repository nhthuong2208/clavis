"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, CheckIcon, CircleHelpIcon, PartyPopperIcon, Undo2Icon, Volume2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { loadHskState, saveHskState } from "@/lib/db/hsk";
import type { Word } from "@/lib/db/types";
import { changeWordStatus, undoStatusChange, type StatusUndo } from "@/lib/db/word-status";
import { fetchAllRows } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { hskLabel, type HskLevel } from "@/lib/hsk/levels";
import { withPriority, withTriagePosition, type HskState } from "@/lib/hsk/state";
import { loadStudySettings, type StudySettings } from "@/lib/settings";
import { speak } from "@/lib/speech";
import { Scheduler } from "@/lib/srs/scheduler";
import { cn } from "@/lib/utils";

type Choice = "known" | "learning" | "unknown";

const CHOICES: { id: Choice; key: string; label: string; hint: string; icon: typeof CheckIcon; variant: "default" | "outline" | "secondary" }[] = [
  { id: "known", key: "1", label: "Biết", hint: "Đã biết · ôn lại sau 2–4 tuần", icon: CheckIcon, variant: "default" },
  { id: "learning", key: "2", label: "Chưa chắc", hint: "Đưa vào học ngay", icon: CircleHelpIcon, variant: "secondary" },
  { id: "unknown", key: "3", label: "Không biết", hint: "Giữ chưa học, lên đầu lộ trình", icon: XIcon, variant: "outline" },
];

type HistoryEntry = { index: number; choice: Choice; word: Word; prevState: HskState; undo: StatusUndo | null };

const SWIPE = 80;

/** PLAN §10.5 (2): one catalog word at a time → Biết / Chưa chắc / Không biết. */
export function HskTriage({ level }: { level: HskLevel }) {
  const sb = useSupabase();
  const { enqueue } = useEnrichQueue();
  const [words, setWords] = useState<Word[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [tally, setTally] = useState<Record<Choice, number>>({ known: 0, learning: 0, unknown: 0 });
  const [historySize, setHistorySize] = useState(0);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const history = useRef<HistoryEntry[]>([]);
  const state = useRef<HskState>({ triage: {}, priority: [] });
  const ctx = useRef<{ settings: StudySettings; scheduler: Scheduler } | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const load = useCallback(
    async (fromStart = false) => {
      try {
        const [hsk, settings, list] = await Promise.all([
          loadHskState(sb),
          loadStudySettings(sb),
          fetchAllRows<Word>((from, to) =>
            sb.from("words").select("*").eq("hsk_level", level).eq("status", "catalog").order("hsk_order").range(from, to),
          ),
        ]);
        ctx.current = { settings, scheduler: await Scheduler.create(settings.retention, settings.fsrsWeights) };
        state.current = fromStart ? { ...hsk, triage: { ...hsk.triage, [level]: 0 } } : hsk;
        const resumeAfter = state.current.triage[level] ?? 0;
        setWords(list.filter((w) => (w.hsk_order ?? 0) > resumeAfter));
        setIndex(0);
        setRevealed(false);
        history.current = [];
        setHistorySize(0);
      } catch (e) {
        toast.error(`Không tải được danh sách: ${errorMessage(e)}`);
        setWords((w) => w ?? []);
      }
    },
    [sb, level],
  );

  useEffect(() => {
    void load();
  }, [load]);

  /** DB writes run one after another so an undo never overtakes the change it reverts. */
  const queueWrite = useCallback((run: () => Promise<void>) => {
    writes.current = writes.current.then(run).catch((e) => toast.error(`Không lưu được: ${errorMessage(e)}`));
  }, []);

  const current = words?.[index] ?? null;

  const choose = useCallback(
    (choice: Choice) => {
      if (!current || !ctx.current) return;
      const prevState = state.current;
      let next = withTriagePosition(prevState, level, current.hsk_order ?? 0);
      next = withPriority(next, current.id, choice === "unknown");
      state.current = next;
      const entry: HistoryEntry = { index, choice, word: current, prevState, undo: null };
      history.current.push(entry);
      setHistorySize(history.current.length);
      setTally((t) => ({ ...t, [choice]: t[choice] + 1 }));
      setIndex((i) => i + 1);
      setRevealed(false);
      const { settings, scheduler } = ctx.current;
      queueWrite(async () => {
        if (choice !== "unknown") {
          const res = await changeWordStatus(sb, scheduler, [current.id], choice);
          entry.undo = res.undo;
          if (settings.autoEnrich && res.needEnrich.length) enqueue(res.needEnrich);
        }
        await saveHskState(sb, next);
      });
    },
    [current, index, level, sb, enqueue, queueWrite],
  );

  const undoLast = useCallback(() => {
    const entry = history.current.pop();
    if (!entry) return;
    setHistorySize(history.current.length);
    state.current = entry.prevState;
    setIndex(entry.index);
    setRevealed(true);
    setTally((t) => ({ ...t, [entry.choice]: Math.max(0, t[entry.choice] - 1) }));
    queueWrite(async () => {
      if (entry.undo) await undoStatusChange(sb, entry.undo);
      await saveHskState(sb, entry.prevState);
    });
  }, [sb, queueWrite]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.altKey) return;
      const choice = CHOICES.find((c) => c.key === e.key);
      if (choice) {
        e.preventDefault();
        choose(choice.id);
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setRevealed(true);
      } else if (e.key === "z" || e.key === "Backspace") {
        e.preventDefault();
        undoLast();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, undoLast]);

  function onPointerUp(e: React.PointerEvent) {
    const start = dragStart.current;
    dragStart.current = null;
    setDrag(null);
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return setRevealed(true);
    if (dy < -SWIPE && Math.abs(dy) > Math.abs(dx)) return choose("learning");
    if (dx > SWIPE) return choose("known");
    if (dx < -SWIPE) return choose("unknown");
  }

  const back = (
    <Link href={`/hsk/${level}`} className="text-muted-foreground inline-flex min-h-11 items-center gap-1 text-sm md:min-h-0">
      <ArrowLeftIcon className="size-4" /> {hskLabel(level)}
    </Link>
  );

  if (!words) {
    return (
      <div className="space-y-4">
        {back}
        <Skeleton className="mx-auto h-72 w-full max-w-md rounded-2xl" />
      </div>
    );
  }

  const total = words.length;
  const swipeHint = drag ? (drag.y < -SWIPE / 2 && Math.abs(drag.y) > Math.abs(drag.x) ? "learning" : drag.x > SWIPE / 2 ? "known" : drag.x < -SWIPE / 2 ? "unknown" : null) : null;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="flex items-center justify-between gap-2">
        {back}
        <span className="text-muted-foreground text-sm tabular-nums">
          {Math.min(index + 1, total).toLocaleString("vi-VN")}/{total.toLocaleString("vi-VN")}
        </span>
      </div>
      <div className="bg-muted h-1.5 overflow-hidden rounded-full" aria-hidden>
        <div className="bg-primary h-full transition-[width]" style={{ width: `${total ? (index / total) * 100 : 100}%` }} />
      </div>

      {!current ? (
        <div className="space-y-4 rounded-2xl border p-8 text-center">
          <PartyPopperIcon className="text-primary mx-auto size-10" />
          <p className="text-lg font-semibold">
            {total === 0 ? `Không còn từ chưa học ở ${hskLabel(level)} từ vị trí này.` : `Đã lướt hết ${hskLabel(level)}!`}
          </p>
          <p className="text-muted-foreground text-sm">
            Lượt này: {tally.known} biết · {tally.learning} chưa chắc · {tally.unknown} không biết.
          </p>
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Link href={`/hsk/${level}`} className={buttonVariants()}>
              Xem {hskLabel(level)}
            </Link>
            <Button variant="outline" onClick={() => void load(true)}>
              Lướt lại từ đầu
            </Button>
            {historySize > 0 && (
              <Button variant="ghost" onClick={undoLast}>
                <Undo2Icon /> Hoàn tác
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div
            role="button"
            tabIndex={0}
            aria-label={revealed ? undefined : "Chạm để xem pinyin và nghĩa"}
            onPointerDown={(e) => {
              dragStart.current = { x: e.clientX, y: e.clientY };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const s = dragStart.current;
              if (s) setDrag({ x: e.clientX - s.x, y: e.clientY - s.y });
            }}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              dragStart.current = null;
              setDrag(null);
            }}
            style={drag ? { transform: `translate(${drag.x}px, ${Math.min(0, drag.y)}px) rotate(${drag.x / 30}deg)` } : undefined}
            className={cn(
              "flex min-h-72 cursor-pointer touch-none flex-col items-center justify-center gap-3 rounded-2xl border p-6 text-center select-none",
              !drag && "transition-transform",
              swipeHint === "known" && "border-primary",
              swipeHint === "unknown" && "border-destructive",
              swipeHint === "learning" && "border-foreground/40",
            )}
          >
            <span className="text-muted-foreground text-xs tabular-nums">#{current.hsk_order}</span>
            <span lang="zh" className="font-han text-6xl leading-tight">
              {current.term}
            </span>
            {revealed ? (
              <div className="space-y-1">
                <p className="text-primary text-xl">{current.reading}</p>
                {Array.isArray(current.extra?.readings) && (
                  <p className="text-muted-foreground text-xs">Còn đọc: {(current.extra.readings as string[]).join(", ")}</p>
                )}
                <p>{current.meaning_vi || <span className="text-muted-foreground text-sm">Chưa có nghĩa tiếng Việt</span>}</p>
                {current.pos && <p className="text-muted-foreground text-xs">{current.pos}</p>}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">Chạm để xem pinyin và nghĩa</p>
            )}
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => speak(current.term)}>
              <Volume2Icon /> Nghe
            </Button>
            <Button variant="ghost" size="sm" onClick={undoLast} disabled={historySize === 0}>
              <Undo2Icon /> Hoàn tác
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {CHOICES.map((c) => (
              <Button key={c.id} variant={c.variant} className="h-auto min-h-14 flex-col gap-0.5 py-2" onClick={() => choose(c.id)} title={c.hint}>
                <span className="flex items-center gap-1">
                  <c.icon className="size-4" /> {c.label}
                </span>
                <span className="text-[11px] opacity-70">phím {c.key}</span>
              </Button>
            ))}
          </div>
          <p className="text-muted-foreground text-center text-xs">
            Vuốt phải: Biết · vuốt lên: Chưa chắc · vuốt trái: Không biết. Vị trí được lưu để lần sau lướt tiếp.
          </p>
        </>
      )}
    </div>
  );
}
