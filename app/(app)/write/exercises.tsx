"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeTerm } from "@/lib/lang/zh";
import { assembleTiles, chooseOptions } from "@/lib/write/exercise";
import { cn } from "@/lib/utils";

/** What an exercise reports when the learner is done with it (PLAN §11.4 auto-grading). */
export type ExerciseResult = { mistakes: number; usedHint: boolean; gaveUp: boolean };

type Props = {
  term: string;
  /** A wrong pick: the whole option ("持" / "等持") or a single tile. Used to record confusions. */
  onWrong: (picked: string, position?: number) => void;
  onDone: (r: ExerciseResult) => void;
};

/** "Chọn chữ": 1 of 4, distractors look alike. Wrong options are crossed out; 3 wrong = Again. */
export function ChooseExercise({ term, onWrong, onDone, options: given }: Props & { options?: string[] }) {
  const options = useMemo(() => given ?? chooseOptions(term), [term, given]);
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);

  function pick(option: string) {
    if (solved || wrong.includes(option)) return;
    if (option === term) {
      setSolved(true);
      onDone({ mistakes: wrong.length, usedHint: false, gaveUp: false });
      return;
    }
    setWrong((w) => [...w, option]);
    onWrong(option);
  }

  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="Chọn chữ đúng">
      {options.map((o, i) => {
        const isWrong = wrong.includes(o);
        const isRight = solved && o === term;
        return (
          <button
            key={o}
            type="button"
            onClick={() => pick(o)}
            disabled={solved || isWrong}
            className={cn(
              "font-han flex min-h-20 items-center justify-center rounded-xl border text-3xl transition-colors md:text-4xl",
              isRight && "border-primary bg-primary/10 text-primary",
              isWrong && "text-muted-foreground border-dashed line-through opacity-60",
              !isRight && !isWrong && "hover:bg-muted active:bg-muted",
            )}
            lang="zh"
            aria-keyshortcuts={String(i + 1)}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

/** "Ghép chữ": tap the word's characters in order from a shuffled grid of 8–12 look-alikes. */
export function AssembleExercise({ term, onWrong, onDone }: Props) {
  const chars = useMemo(() => [...term], [term]);
  const tiles = useMemo(() => assembleTiles(term), [term]);
  const [used, setUsed] = useState<number[]>([]);
  const [flash, setFlash] = useState<number | null>(null);
  const mistakes = useRef(0);
  const filled = used.length;
  const solved = filled === chars.length;

  function tap(i: number) {
    if (solved || used.includes(i)) return;
    if (tiles[i] === chars[filled]) {
      const next = [...used, i];
      setUsed(next);
      if (next.length === chars.length) onDone({ mistakes: mistakes.current, usedHint: false, gaveUp: false });
      return;
    }
    mistakes.current++;
    setFlash(i);
    setTimeout(() => setFlash((f) => (f === i ? null : f)), 450);
    onWrong(tiles[i], filled);
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-center gap-2" aria-live="polite">
        {chars.map((c, i) => (
          <span
            key={i}
            className={cn(
              "font-han flex size-14 items-center justify-center rounded-lg border-2 text-3xl",
              i < filled ? "border-primary bg-primary/10" : i === filled ? "border-primary border-dashed" : "border-dashed",
            )}
            lang="zh"
          >
            {i < filled ? c : ""}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Chọn từng chữ theo thứ tự">
        {tiles.map((t, i) => (
          <button
            key={i}
            type="button"
            onClick={() => tap(i)}
            disabled={solved || used.includes(i)}
            className={cn(
              "font-han flex min-h-14 items-center justify-center rounded-lg border text-2xl transition-colors",
              used.includes(i) && "opacity-25",
              flash === i && "border-destructive bg-destructive/10 text-destructive",
              flash !== i && !used.includes(i) && "hover:bg-muted active:bg-muted",
            )}
            lang="zh"
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Gõ chữ": type with the phone's / computer's pinyin keyboard; compared after normalising. */
export function TypeExercise({ term, onWrong, onDone, reading }: Props & { reading: string | null }) {
  const [value, setValue] = useState("");
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const chars = [...term];

  function submit() {
    const typed = normalizeTerm(value);
    if (!typed) return;
    if (typed === term) {
      onDone({ mistakes: tries, usedHint: hint > 0, gaveUp: false });
      return;
    }
    setTries((t) => t + 1);
    setFeedback(`Chưa đúng (${tries + 1}). Thử lại hoặc xem gợi ý.`);
    onWrong(typed);
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        autoFocus
        lang="zh"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Gõ chữ Hán…"
        className="font-han h-14 text-center text-2xl md:h-14 md:text-2xl"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Gõ chữ Hán"
      />
      {hint > 0 && (
        <p className="text-muted-foreground text-center text-sm">
          Gợi ý:{" "}
          <span className="font-han text-foreground text-lg" lang="zh">
            {chars.slice(0, hint).join("")}
            {"＿".repeat(Math.max(0, chars.length - hint))}
          </span>
          {reading && <span className="ml-2">({reading})</span>}
        </p>
      )}
      {feedback && <p className="text-destructive text-center text-sm">{feedback}</p>}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setHint((h) => Math.min(chars.length - 1 || 1, h + 1))}
          disabled={hint >= Math.max(1, chars.length - 1)}
        >
          Gợi ý
        </Button>
        <Button type="button" variant="ghost" onClick={() => onDone({ mistakes: tries, usedHint: hint > 0, gaveUp: true })}>
          Chịu
        </Button>
        <Button type="submit" className="flex-1">
          Kiểm tra
        </Button>
      </div>
    </form>
  );
}
