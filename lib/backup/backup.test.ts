import { describe, expect, it } from "vitest";
import type { Word, WordContext } from "@/lib/db/types";
import { toAnkiCsv } from "./anki-csv";
import { backupFileName, backupFileSchema } from "./format";
import { planRestore } from "./restore";

const tables = (over: Record<string, unknown[]> = {}) => ({
  words: [],
  contexts: [],
  cards: [],
  review_logs: [],
  notes: [],
  settings: [],
  sources: [],
  word_sources: [],
  ...over,
}) as never;

describe("planRestore", () => {
  it("restores pre-HSK backups as learning words, keeps a stored status", () => {
    const backup = {
      tables: tables({
        words: [
          { id: "w1", language: "zh", term: "注意" },
          { id: "w2", language: "zh", term: "了解", status: "known" },
        ],
      }),
    };
    const plan = planRestore(backup, { words: [{ id: "seed1", language: "zh", term: "注意" }], cards: [], logs: [] });
    expect(plan.words.map((w) => [w.id, w.status])).toEqual([
      ["seed1", "learning"],
      ["w2", "known"],
    ]);
  });

  it("is idempotent when restoring into the same data", () => {
    const backup = {
      tables: tables({
        words: [{ id: "w1", language: "zh", term: "注意" }],
        cards: [{ id: "c1", word_id: "w1", card_type: "recognize" }],
        review_logs: [{ id: 5, card_id: "c1", reviewed_at: "2026-12-01T00:00:00Z", rating: 3 }],
      }),
    };
    const plan = planRestore(backup, {
      words: [{ id: "w1", language: "zh", term: "注意" }],
      cards: [{ id: "c1", word_id: "w1", card_type: "recognize" }],
      logs: [{ card_id: "c1", reviewed_at: "2026-12-01T00:00:00+00:00" }],
    });
    expect(plan.words[0].id).toBe("w1");
    expect(plan.cards[0].id).toBe("c1");
    expect(plan.review_logs).toEqual([]);
  });

  it("maps words / cards onto existing ids with the same term / type and remaps references", () => {
    const backup = {
      tables: tables({
        words: [{ id: "old-w", language: "zh", term: "注意" }],
        contexts: [{ id: "x1", word_id: "old-w", kind: "chunk", text: "引起注意" }],
        cards: [{ id: "old-c", word_id: "old-w", card_type: "recognize", fsrs: { reps: 3 } }],
        review_logs: [{ id: 9, card_id: "old-c", reviewed_at: "2026-12-01T00:00:00Z", rating: 3 }],
        word_sources: [{ word_id: "old-w", source_id: "s1" }],
      }),
    };
    const plan = planRestore(backup, {
      words: [{ id: "new-w", language: "zh", term: "注意" }],
      cards: [{ id: "new-c", word_id: "new-w", card_type: "recognize" }],
      logs: [],
    });
    expect(plan.words[0].id).toBe("new-w");
    expect(plan.contexts[0].word_id).toBe("new-w");
    expect(plan.cards[0]).toMatchObject({ id: "new-c", word_id: "new-w", fsrs: { reps: 3 } });
    expect(plan.review_logs[0]).toEqual({ card_id: "new-c", reviewed_at: "2026-12-01T00:00:00Z", rating: 3 });
    expect(plan.word_sources[0].word_id).toBe("new-w");
  });
});

describe("backup format", () => {
  it("validates files and fills missing tables", () => {
    const parsed = backupFileSchema.parse({ app: "clavis", version: 1, exported_at: "x", tables: { words: [] } });
    expect(parsed.tables.cards).toEqual([]);
    expect(backupFileSchema.safeParse({ app: "other", version: 1, exported_at: "x", tables: { words: [] } }).success).toBe(false);
  });

  it("names files so they sort by time", () => {
    expect(backupFileName(new Date("2026-12-13T09:30:00.123Z"))).toBe("clavis-2026-12-13T09-30-00Z.json.gz");
  });
});

describe("toAnkiCsv", () => {
  it("writes Anki header lines, quotes fields and builds an HTML back", () => {
    const word = {
      id: "w1",
      term: "注意",
      reading: "zhùyì",
      meaning_vi: 'chú ý, "để ý"',
      extra: { han_viet: "chú ý" },
      note: null,
      tags: ["Bài 12"],
    } as unknown as Word;
    const ctx = [{ word_id: "w1", kind: "chunk", text: "引起注意", translation_vi: "thu hút sự chú ý" }] as WordContext[];
    const csv = toAnkiCsv([word], ctx);
    const lines = csv.trim().split("\n");
    expect(lines.slice(0, 4)).toEqual(["#separator:Comma", "#html:true", "#columns:Front,Back,Tags", "#tags column:3"]);
    expect(lines[4]).toMatch(/^注意,"<b>zhùyì<\/b><br><br><i>chú ý<\/i><br><br>chú ý, ""để ý""<br><br>引起注意 — thu hút sự chú ý",Bài_12 clavis$/);
  });
});
