import { describe, expect, it } from "vitest";
import { applyVocabMerge, loadMergeExisting } from "@/lib/db/vocab-import";
import { fakeSupabase } from "@/lib/test/fake-supabase";
import { FILE_TAG, OUTSIDE_HSK_TAG, planVocabMerge } from "./vocab-merge";
import type { VocabRow } from "./xlsx-vocab";

const row = (term: string, fields: Partial<VocabRow> = {}): VocabRow => ({
  stt: 1,
  term,
  pinyin: null,
  meaning_vi: null,
  gloss_en: null,
  han_viet: null,
  pos: null,
  level: "1",
  group: null,
  sheet: "HSK1",
  row: 2,
  ...fields,
});

const rows: VocabRow[] = [
  row("爱", { stt: 1, pinyin: "ài", meaning_vi: "yêu", gloss_en: "love", pos: "动" }),
  row("得", { stt: 2, pinyin: "dé", meaning_vi: "được", gloss_en: "get" }),
  row("北京", { stt: 3, pinyin: "běijīng", meaning_vi: "Bắc Kinh", gloss_en: "Beijing", level: "2" }),
  row("八", { stt: 4, pinyin: "bá", meaning_vi: "số 8" }),
];

function library() {
  return {
    words: [
      // HSK word the user edited: meaning, pos and Hán Việt must stay.
      {
        id: "w-ai",
        language: "zh",
        term: "爱",
        reading: "ài",
        meaning_vi: "yêu (sửa tay)",
        pos: "động từ",
        extra: { han_viet: "ÁI" },
        hsk_level: "1",
        status: "learning",
        tags: ["Bài 1"],
      },
      // Polyphone: "dé" is one of its readings, so not a different pinyin.
      {
        id: "w-de",
        language: "zh",
        term: "得",
        reading: "de",
        meaning_vi: null,
        pos: "助",
        extra: { readings: ["dé", "děi"] },
        hsk_level: "2",
        status: "catalog",
        tags: [],
      },
      { id: "w-ba", language: "zh", term: "八", reading: "bā", meaning_vi: null, pos: "数", extra: {}, hsk_level: "1", status: "catalog", tags: [] },
    ] as Record<string, unknown>[],
  };
}

describe("planVocabMerge (PLAN §11.3)", () => {
  it("fills only empty fields, keeps the syllabus pinyin and adds unknown words as catalog", () => {
    const db = library();
    const plan = planVocabMerge(rows, db.words as never);
    expect(plan.report).toMatchObject({ matched: 3, matchedHsk: 3, inserted: 1, unchanged: 0 });
    expect(plan.report.pinyinDiff).toEqual([{ term: "八", reading: "bā", file: "bá" }]);

    const ai = plan.updates.find((u) => u.id === "w-ai")!;
    expect(ai.patch).toEqual({
      extra: { han_viet: "ÁI", gloss_en: "love", file_level: "1", file_stt: 1 },
    });
    const de = plan.updates.find((u) => u.id === "w-de")!;
    expect(de.patch).toMatchObject({ meaning_vi: "được" });
    expect(de.patch.extra).toMatchObject({ meaning_source: "file", gloss_en: "get", readings: ["dé", "děi"] });
    expect((de.patch.extra as Record<string, unknown>).pinyin_alt).toBeUndefined();
    const ba = plan.updates.find((u) => u.id === "w-ba")!;
    expect(ba.patch.extra).toMatchObject({ pinyin_alt: "bá" });
    expect(ba.patch).not.toHaveProperty("reading");

    expect(plan.inserts).toEqual([
      {
        language: "zh",
        term: "北京",
        reading: "běijīng",
        meaning_vi: "Bắc Kinh",
        pos: null,
        extra: { file_level: "2", file_stt: 3, gloss_en: "Beijing", meaning_source: "file" },
        tags: [FILE_TAG, OUTSIDE_HSK_TAG],
        status: "catalog",
        hsk_level: null,
      },
    ]);
  });

  it("dry run writes nothing; writing twice creates no duplicates and changes nothing more", async () => {
    const db = library();
    const sb = fakeSupabase(db);
    const before = JSON.stringify(db);
    const plan = planVocabMerge(rows, await loadMergeExisting(sb));
    expect(JSON.stringify(db)).toBe(before); // planning (the dry run) never writes

    await applyVocabMerge(sb, plan);
    expect(db.words).toHaveLength(4);
    const ai = db.words.find((w) => w.id === "w-ai")!;
    expect(ai).toMatchObject({ meaning_vi: "yêu (sửa tay)", pos: "động từ", reading: "ài", status: "learning", tags: ["Bài 1"] });
    expect(db.words.find((w) => w.term === "北京")).toMatchObject({ status: "catalog", tags: [FILE_TAG, OUTSIDE_HSK_TAG] });

    const again = planVocabMerge(rows, await loadMergeExisting(sb));
    expect(again.inserts).toEqual([]);
    expect(again.updates).toEqual([]);
    expect(again.report.unchanged).toBe(4);
    await applyVocabMerge(sb, again);
    expect(db.words).toHaveLength(4);
  });
});
