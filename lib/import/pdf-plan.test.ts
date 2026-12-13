import { describe, expect, it } from "vitest";
import { batchPageTexts, batchText, countHan, formatPages, planPages } from "./pdf-plan";
import { normalizeExtracted } from "./extracted";

describe("planPages", () => {
  const pages = [
    { page: 1, text: "第十二课 注意 认识 了解 知道" }, // 11 Han
    { page: 2, text: "  " }, // scanned
    { page: 3, text: "Lesson 3 学习" }, // 2 Han
  ];

  it("auto: text pages need enough Han characters, the rest go to vision", () => {
    expect(countHan(pages[0].text)).toBeGreaterThanOrEqual(8);
    const plan = planPages(pages, "auto");
    expect(plan.textPages.map((p) => p.page)).toEqual([1]);
    expect(plan.imagePages).toEqual([2, 3]);
  });

  it("text / image modes force one path", () => {
    expect(planPages(pages, "text").textPages.map((p) => p.page)).toEqual([1, 3]);
    expect(planPages(pages, "image").imagePages).toEqual([1, 2, 3]);
  });
});

describe("batching", () => {
  it("groups pages up to the size limit and splits long pages", () => {
    const batches = batchPageTexts(
      [
        { page: 1, text: "a".repeat(40) },
        { page: 2, text: "b".repeat(40) },
        { page: 3, text: "c".repeat(150) },
      ],
      100,
    );
    expect(batches.map((b) => b.pages)).toEqual([[1, 2], [3], [3]]);
    expect(batches.every((b) => b.text.length <= 100)).toBe(true);
  });

  it("splits pasted text on line boundaries", () => {
    const parts = batchText(["一".repeat(60), "二".repeat(60), "三".repeat(30)].join("\n"), 100);
    expect(parts).toHaveLength(2);
    expect(parts[1]).toBe(`${"二".repeat(60)}\n${"三".repeat(30)}`);
  });

  it("formats page ranges", () => {
    expect(formatPages([3])).toBe("Trang 3");
    expect(formatPages([3, 4, 5])).toBe("Trang 3–5");
  });
});

describe("normalizeExtracted", () => {
  it("simplifies terms, keeps valid pinyin and drops junk", () => {
    expect(
      normalizeExtracted([
        { term: "註意", reading: "zhu4yi4", meaning_vi: " chú ý " },
        { term: "1.", reading: "", meaning_vi: "" },
        { term: "认识", reading: "quen biết", meaning_vi: "" },
      ]),
    ).toEqual([
      { term: "注意", reading: "zhùyì", meaning: "chú ý" },
      { term: "认识", reading: undefined, meaning: undefined },
    ]);
  });
});
