"use client";

import { useEffect, useRef, useState } from "react";
import type HanziWriter from "hanzi-writer";
import { RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { charDataLoader, writerColors } from "./hanzi-data";

export type HandwriteResult = {
  /** Strokes that needed more than one try (a stroke with many misses counts once). */
  mistakes: number;
  /** A stroke was missed 3 times, so Hanzi Writer showed it. */
  usedHint: boolean;
};

/** Writing area size: at least 280×280 (PLAN §11.6), up to 320 on larger screens. */
const SIZE = 300;

/**
 * PLAN §11.4 "Viết tay": Hanzi Writer quiz, one character after another. After 3 misses on a
 * stroke the stroke is hinted. Page scrolling is blocked while writing (touch-action: none).
 */
export function HandwriteQuiz({ term, onDone }: { term: string; onDone: (r: HandwriteResult) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const chars = [...term];
  const [index, setIndex] = useState(0);
  const stats = useRef({ missedStrokes: new Set<string>(), usedHint: false });
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  /** Quiz callbacks for character `i`; `alive` stops a cancelled quiz from moving on. */
  const quizOptions = (i: number, alive: () => boolean) => ({
    onMistake: (s: { strokeNum: number; mistakesOnStroke: number }) => {
      stats.current.missedStrokes.add(`${i}:${s.strokeNum}`);
      if (s.mistakesOnStroke >= 3) stats.current.usedHint = true;
    },
    onComplete: () => {
      if (!alive()) return;
      if (i + 1 < chars.length) setTimeout(() => setIndex(i + 1), 500);
      else {
        const { missedStrokes, usedHint } = stats.current;
        setTimeout(() => onDoneRef.current({ mistakes: missedStrokes.size, usedHint }), 400);
      }
    },
  });

  useEffect(() => {
    let cancelled = false;
    const el = box.current;
    if (!el) return;
    const char = chars[index];
    void import("hanzi-writer").then(({ default: Writer }) => {
      if (cancelled) return;
      el.replaceChildren();
      const w = Writer.create(el, char, {
        width: SIZE,
        height: SIZE,
        padding: 12,
        showOutline: false,
        showCharacter: false,
        showHintAfterMisses: 3,
        highlightOnComplete: true,
        drawingWidth: 10,
        charDataLoader,
        ...writerColors(),
      });
      writer.current = w;
      void w.quiz(quizOptions(index, () => !cancelled));
    });
    return () => {
      cancelled = true;
      writer.current?.cancelQuiz();
      writer.current = null;
      el.replaceChildren();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when the character changes
  }, [term, index]);

  function restart() {
    // "Viết lại": clear the current character and start its quiz again (mistakes so far still count).
    const w = writer.current;
    if (!w) return;
    w.cancelQuiz();
    void w.quiz(quizOptions(index, () => writer.current === w));
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {chars.length > 1 && (
        <div className="flex gap-1" aria-label={`Chữ ${index + 1}/${chars.length}`}>
          {chars.map((c, i) => (
            <span
              key={i}
              className={
                i < index
                  ? "font-han bg-primary/10 text-primary flex size-9 items-center justify-center rounded-md text-xl"
                  : i === index
                    ? "border-primary size-9 rounded-md border-2"
                    : "bg-muted size-9 rounded-md"
              }
              lang="zh"
            >
              {i < index ? c : ""}
            </span>
          ))}
        </div>
      )}
      <div
        className="bg-background relative touch-none overscroll-contain rounded-xl border select-none"
        style={{ width: SIZE, height: SIZE }}
      >
        {/* 米字格 guide lines */}
        <svg className="text-muted-foreground/25 pointer-events-none absolute inset-0" viewBox="0 0 100 100" aria-hidden>
          <g stroke="currentColor" strokeWidth="0.4" strokeDasharray="2 2" fill="none">
            <line x1="0" y1="50" x2="100" y2="50" />
            <line x1="50" y1="0" x2="50" y2="100" />
            <line x1="0" y1="0" x2="100" y2="100" />
            <line x1="100" y1="0" x2="0" y2="100" />
          </g>
        </svg>
        <div ref={box} className="relative" aria-label="Vùng viết tay" />
      </div>
      <Button variant="outline" size="sm" onClick={restart}>
        <RotateCcwIcon /> Viết lại
      </Button>
    </div>
  );
}
