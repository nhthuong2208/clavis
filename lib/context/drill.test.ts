import { describe, expect, it } from "vitest";
import { compareWordsError, parseCompareWords } from "./compare-input";
import { pickDrillTargets } from "./drill";

describe("pickDrillTargets", () => {
  const c = (term: string, chunks = 0) => ({
    term,
    meaning: null,
    chunks: Array.from({ length: chunks }, (_, i) => ({ zh: `${term}${i}`, vi: null })),
  });

  it("prefers words with chunks, dedupes and caps chunks", () => {
    const picked = pickDrillTargets([c("一"), c("二", 6), c("三"), c("二", 6), c("四", 1)], 3, () => 0.5);
    expect(picked).toHaveLength(3);
    expect(picked.slice(0, 2).map((p) => p.term).sort()).toEqual(["二", "四"]);
    expect(picked.find((p) => p.term === "二")!.chunks).toHaveLength(4);
  });

  it("returns fewer when there are not enough words", () => {
    expect(pickDrillTargets([c("一")], 5)).toHaveLength(1);
  });
});

describe("parseCompareWords", () => {
  it("splits on spaces / 、 / commas, simplifies and dedupes", () => {
    expect(parseCompareWords("知道 認識、了解, 知道")).toEqual(["知道", "认识", "了解"]);
    expect(compareWordsError(["知道"])).toMatch(/ít nhất/);
    expect(compareWordsError(["一", "二", "三", "四", "五"])).toMatch(/Tối đa/);
    expect(compareWordsError(["知道", "认识"])).toBeNull();
  });
});
