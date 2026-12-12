import { describe, expect, it } from "vitest";
import { parseCsvLine, parseLine, parseText } from "./parse-text";

describe("parseLine", () => {
  it("parses a bare term", () => {
    expect(parseLine("注意")).toEqual([{ term: "注意" }]);
  });

  it("parses term + Vietnamese meaning", () => {
    expect(parseLine("注意 chú ý")).toEqual([{ term: "注意", meaning: "chú ý" }]);
    expect(parseLine("注意 - để ý")).toEqual([{ term: "注意", meaning: "để ý" }]);
    expect(parseLine("注意: chú ý, để ý")).toEqual([{ term: "注意", meaning: "chú ý, để ý" }]);
  });

  it("detects pinyin between term and meaning", () => {
    expect(parseLine("学习 xuéxí học tập")).toEqual([{ term: "学习", reading: "xuéxí", meaning: "học tập" }]);
    expect(parseLine("注意 zhù yì - chú ý")).toEqual([{ term: "注意", reading: "zhù yì", meaning: "chú ý" }]);
    expect(parseLine("注意 (zhu4yi4) chú ý")).toEqual([{ term: "注意", reading: "zhùyì", meaning: "chú ý" }]);
  });

  it("does not mistake Vietnamese for pinyin", () => {
    expect(parseLine("出 ra ngoài")[0].reading).toBeUndefined();
    expect(parseLine("出 chu")[0]).toEqual({ term: "出", reading: "chu" });
    expect(parseLine("注意 chú ý")[0].reading).toBeUndefined();
  });

  it("parses Anki/TSV exports", () => {
    expect(parseLine("注意\tzhùyì\tchú ý")).toEqual([{ term: "注意", reading: "zhùyì", meaning: "chú ý" }]);
    expect(parseLine("<b>注意</b>\tchú ý")).toEqual([{ term: "注意", meaning: "chú ý" }]);
  });

  it("parses CSV, including quoted meanings with commas", () => {
    expect(parseLine('注意,zhùyì,"chú ý, để ý"')).toEqual([
      { term: "注意", reading: "zhùyì", meaning: "chú ý, để ý" },
    ]);
    expect(parseLine("认识,quen biết")).toEqual([{ term: "认识", meaning: "quen biết" }]);
  });

  it("splits lines that only contain several terms", () => {
    expect(parseLine("知道 认识 了解").map((e) => e.term)).toEqual(["知道", "认识", "了解"]);
    expect(parseLine("知道、认识").map((e) => e.term)).toEqual(["知道", "认识"]);
  });

  it("normalises traditional characters and strips numbering", () => {
    expect(parseLine("1. 認識 quen biết")).toEqual([{ term: "认识", meaning: "quen biết" }]);
    expect(parseLine("- 注意")).toEqual([{ term: "注意" }]);
  });

  it("ignores lines without Chinese and comments", () => {
    expect(parseLine("term,pinyin,meaning")).toEqual([]);
    expect(parseLine("#separator:tab")).toEqual([]);
  });
});

describe("parseCsvLine", () => {
  it("handles escaped quotes", () => {
    expect(parseCsvLine('a,"b ""c"", d",e')).toEqual(["a", 'b "c", d', "e"]);
  });
});

describe("parseText", () => {
  it("merges duplicates and reports skipped lines", () => {
    const result = parseText("﻿注意\n\nBài 12\n注意 chú ý\n認識\n#comment");
    expect(result.entries).toEqual([{ term: "注意", meaning: "chú ý" }, { term: "认识" }]);
    expect(result.merged).toBe(1);
    expect(result.skipped).toEqual(["Bài 12"]);
  });
});
