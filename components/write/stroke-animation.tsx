"use client";

import { useEffect, useRef, useState } from "react";
import type HanziWriter from "hanzi-writer";
import { PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { charDataLoader, loadCharData, writerColors } from "./hanzi-data";

/** Stroke-order animation of every character of a word (PLAN §11.4: shown after each card). */
export function StrokeAnimation({ term, size = 88 }: { term: string; size?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const writers = useRef<HanziWriter[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const el = box.current;
    if (!el) return;
    const chars = [...term].filter((c) => /\p{Script=Han}/u.test(c));
    // Loaded on the client only (the library touches the DOM).
    void Promise.all([import("hanzi-writer"), Promise.all(chars.map(loadCharData))]).then(([mod, data]) => {
      const Writer = mod.default;
      if (cancelled) return;
      const ok = data.some(Boolean);
      setAvailable(ok);
      if (!ok) return;
      el.replaceChildren();
      writers.current = chars.flatMap((c, i) => {
        if (!data[i]) return [];
        const cell = document.createElement("div");
        cell.className = "rounded-md border";
        el.appendChild(cell);
        return [
          Writer.create(cell, c, {
            width: size,
            height: size,
            padding: 6,
            showOutline: true,
            showCharacter: false,
            strokeAnimationSpeed: 1.5,
            delayBetweenStrokes: 250,
            charDataLoader,
            ...writerColors(),
          }),
        ];
      });
      void play();
    });
    return () => {
      cancelled = true;
      writers.current = [];
      el.replaceChildren();
    };
  }, [term, size]);

  async function play() {
    for (const w of writers.current) w.hideCharacter();
    for (const w of writers.current) await new Promise<void>((resolve) => w.animateCharacter({ onComplete: () => resolve() }));
  }

  if (available === false) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <div ref={box} className="flex flex-wrap justify-center gap-2" aria-label={`Thứ tự nét: ${term}`} role="img" />
      {available && (
        <Button variant="ghost" size="icon" onClick={() => void play()} aria-label="Xem lại thứ tự nét">
          <PlayIcon />
        </Button>
      )}
    </div>
  );
}
