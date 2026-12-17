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

describe("file group (PLAN §11.3)", () => {
  it("lists words tagged 'ngoài HSK 2025' in file order and adds them after HSK7–9", async () => {
    const { fakeSupabase } = await import("@/lib/test/fake-supabase");
    const { loadFileGroupWords, loadHskProgress } = await import("./hsk");
    const word = (id: string, status: string, tags: string[], extra: Record<string, unknown>, hsk_level: string | null = null) => ({
      id,
      term: id,
      status,
      tags,
      extra,
      hsk_level,
    });
    const sb = fakeSupabase(
      {
        words: [
          word("x5", "catalog", ["file-hsk", "ngoài HSK 2025"], { file_level: "5", file_stt: 1 }),
          word("x1b", "learning", ["file-hsk", "ngoài HSK 2025"], { file_level: "1", file_stt: 9 }),
          word("x1a", "catalog", ["file-hsk", "ngoài HSK 2025"], { file_level: "1", file_stt: 3 }),
          word("own", "learning", ["Bài 1"], {}),
          word("h", "catalog", [], {}, "1"),
        ],
        cards: [],
      },
      { cards: { words: "word_id" } },
    );
    const { words } = await loadFileGroupWords(sb);
    expect(words.map((w) => w.id)).toEqual(["x1a", "x1b", "x5"]);
    const levels = await loadHskProgress(sb);
    expect(levels.map((l) => l.level)).toEqual(["1", "2", "3", "4", "5", "6", "7-9", "ngoai"]);
    expect(levels.at(-1)).toMatchObject({ total: 3, counts: { catalog: 2, learning: 1 } });
  });
});
