"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useSupabase } from "@/hooks/use-supabase";
import { recordConfusions, type ConfusionWord } from "@/lib/db/write";
import { chooseOptions, confusedPairs, shuffle, type Confusion } from "@/lib/write/exercise";
import { ChooseExercise } from "./exercises";

/**
 * PLAN §11.4 "Chữ hay nhầm": extra practice on the words whose characters were mixed up, with the
 * mixed-up characters as distractors. Practice only: the FSRS schedule isn't touched.
 */
export function ConfusionSession({ words, onExit }: { words: ConfusionWord[]; onExit: () => void }) {
  const sb = useSupabase();
  const list = useMemo(() => shuffle(words), [words]);
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState(0);
  const [solved, setSolved] = useState(false);
  const word = list[index] ?? null;

  const options = useMemo(() => {
    if (!word) return [];
    const term = word.term;
    const confusions = (word.extra?.confusions as Confusion[] | undefined) ?? [];
    // Swap each confused character for what was picked instead (已经 → 己经).
    const swapped = confusions
      .filter((c) => term.includes(c.right))
      .map((c) => term.replace(c.right, c.wrong))
      .filter((o) => o !== term);
    const own = [...new Set(swapped)].slice(0, 3);
    const fill = chooseOptions(term).filter((o) => o !== term && !own.includes(o));
    return shuffle([term, ...own, ...fill].slice(0, 4));
  }, [word]);

  if (!word) {
    return (
      <div className="space-y-4 rounded-2xl border p-6 text-center">
        <p className="font-medium">
          Xong {list.length} từ hay nhầm · đúng ngay lần đầu {right}/{list.length}
        </p>
        <Button onClick={onExit}>Quay lại Luyện chữ</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 rounded-2xl border p-4 md:p-6">
      <div className="text-muted-foreground flex items-center justify-between text-sm">
        <span>
          Chữ hay nhầm · {index + 1}/{list.length}
        </span>
        <Button variant="ghost" size="sm" onClick={onExit}>
          Thoát
        </Button>
      </div>
      <div className="space-y-1 text-center">
        <p className="text-xl font-medium">{word.meaning_vi || (word.extra?.gloss_en as string) || "—"}</p>
        {word.reading && <p className="text-muted-foreground">{word.reading}</p>}
      </div>
      <ChooseExercise
        key={word.id}
        term={word.term}
        options={options}
        onWrong={(picked) => void recordConfusions(sb, word.id, confusedPairs(word.term, picked)).catch(() => undefined)}
        onDone={(r) => {
          if (r.mistakes === 0) setRight((n) => n + 1);
          setSolved(true);
        }}
      />
      {solved && (
        <Button
          className="w-full"
          onClick={() => {
            setSolved(false);
            setIndex((i) => i + 1);
          }}
        >
          Tiếp
        </Button>
      )}
    </div>
  );
}
