import { describe, expect, it } from "vitest";
import { pickWriteWords, type WriteCandidate } from "./roadmap";

const w = (id: string, status: string, hsk_order: number | null, file?: [string, number]): WriteCandidate => ({
  id,
  status,
  hsk_order,
  file_level: file?.[0] ?? null,
  file_stt: file?.[1] ?? null,
  created_at: "2026-12-01T00:00:00Z",
});

const words = [
  w("c-1", "catalog", 1, ["1", 1]),
  w("c-301", "catalog", 301, ["2", 1]),
  w("c-302", "catalog", 302, ["2", 2]),
  w("k-900", "known", 900, ["3", 400]),
  w("l-50", "learning", 50, ["1", 50]),
  w("i-2", "ignored", 2, ["1", 2]),
  w("own", "learning", null),
  w("out", "catalog", null, ["5", 7]),
];

describe("pickWriteWords (PLAN §11.5)", () => {
  it("takes studied words without a write card first, then the HSK roadmap from the start level", () => {
    const ids = pickWriteWords(words, new Set(), { source: "hsk", startLevel: "2", lastOrderBefore: 300, count: 10 });
    expect(ids).toEqual(["l-50", "k-900", "own", "c-301", "c-302"]);
  });
  it("skips words that already have a write card and ignored words", () => {
    const ids = pickWriteWords(words, new Set(["l-50", "c-1"]), {
      source: "hsk",
      startLevel: "1",
      lastOrderBefore: 0,
      count: 10,
    });
    expect(ids).toEqual(["k-900", "own", "c-301", "c-302"]);
    expect(ids).not.toContain("i-2");
  });
  it("follows the Excel file order (level, then STT) when chosen", () => {
    const ids = pickWriteWords(words, new Set(), { source: "file", startLevel: "2", lastOrderBefore: 300, count: 10 });
    expect(ids).toEqual(["l-50", "k-900", "own", "c-301", "c-302", "out"]);
  });
  it("respects the count", () => {
    expect(pickWriteWords(words, new Set(), { source: "hsk", startLevel: "1", lastOrderBefore: 0, count: 2 })).toEqual([
      "l-50",
      "k-900",
    ]);
    expect(pickWriteWords(words, new Set(), { source: "hsk", startLevel: "1", lastOrderBefore: 0, count: 0 })).toEqual([]);
  });
});
