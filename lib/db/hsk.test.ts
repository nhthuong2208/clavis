import { describe, expect, it } from "vitest";
import { levelProgress } from "./hsk";

const fsrs = (stability: number) => ({ state: 2, stability }) as never;

describe("levelProgress", () => {
  it("buckets words per level and leaves ignored ones out of the total", () => {
    const words = [
      { id: "a", hsk_level: "1", status: "learning" as const },
      { id: "b", hsk_level: "1", status: "known" as const },
      { id: "c", hsk_level: "1", status: "catalog" as const },
      { id: "d", hsk_level: "1", status: "ignored" as const },
      { id: "e", hsk_level: "1", status: "known" as const },
      { id: "f", hsk_level: null, status: "learning" as const },
      { id: "g", hsk_level: "7-9", status: "catalog" as const },
    ];
    const cards = [
      { word_id: "e", card_type: "recognize" as const, fsrs: fsrs(30) },
      { word_id: "e", card_type: "recall" as const, fsrs: fsrs(25) },
      { word_id: "b", card_type: "recognize" as const, fsrs: fsrs(12) },
    ];
    const [hsk1, , , , , , hsk79] = levelProgress(words, cards);
    expect(hsk1).toEqual({ level: "1", total: 4, ignored: 1, counts: { mastered: 1, learning: 1, known: 1, catalog: 1 } });
    expect(hsk79.counts.catalog).toBe(1);
  });
});
