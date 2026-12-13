import { describe, expect, it } from "vitest";
import { compareWordsError, parseCompareWords } from "./compare-input";
import { displayDrillTitle, drillTitle, pickDrillTargets } from "./drill";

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

import { dialogUserPrompt } from "@/lib/ai/prompts/dialog";
import { drillPayloadSchema } from "./drill-payload";

describe("drillPayloadSchema", () => {
  const grade = {
    score: 80,
    verdict: "natural",
    corrected: "",
    natural: ["我的能力有限。", "这件事我无能为力。"],
    natural_py: "wǒ de nénglì yǒuxiàn.",
    issues: [],
  };
  it("upgrades drills saved before vocab / chunks_to_learn existed", () => {
    const parsed = drillPayloadSchema.parse({
      source: "recent",
      items: [{ vi: "câu", target: "注意安全", hint: "" }],
      answers: ["注意安全"],
      grades: [{ ...grade, chunk_to_learn: { zh: "注意安全", py: "zhùyì ānquán", vi: "chú ý an toàn" } }],
    });
    expect(parsed.items[0].vocab).toEqual([]);
    expect(parsed.grades[0]?.chunks_to_learn).toEqual([{ zh: "注意安全", py: "zhùyì ānquán", vi: "chú ý an toàn" }]);
    const natural = parsed.grades[0]!.natural;
    expect(natural[0]).toEqual({ zh: "我的能力有限。", py: "wǒ de nénglì yǒuxiàn." });
    expect(natural[1].zh).toBe("这件事我无能为力。");
    expect(natural[1].py).toMatch(/wú néng wéi lì/);
  });
});

describe("dialogUserPrompt", () => {
  it("lists earlier dialogues on the topic so the model avoids repeats", () => {
    const text = dialogUserPrompt("Đi khám bệnh", ["医生"], [{ title: "Đau dạ dày", firstLine: "你哪儿不舒服？" }]);
    expect(text).toContain("KHÁC");
    expect(text).toContain("Đau dạ dày (mở đầu: 你哪儿不舒服？)");
    expect(dialogUserPrompt("Đi khám bệnh", [])).not.toContain("KHÁC");
  });
});

describe("drill titles", () => {
  it("never contain the target chunks", () => {
    const t = drillTitle("recent", undefined, "Khả năng của tôi có hạn, việc này e rằng không giúp được anh rồi.");
    expect(t).toMatch(/^Luyện dịch · Vừa ôn 3 ngày gần đây · “Khả năng/);
    expect(t).not.toMatch(/\p{Script=Han}/u);
    expect(drillTitle("tag", "Bài 12", "Câu.")).toContain("Nhãn “Bài 12”");
  });

  it("hides old titles that listed the targets", () => {
    expect(displayDrillTitle("Luyện dịch · 能力有限、感到吃惊")).toBe("Luyện dịch (bài cũ)");
    expect(displayDrillTitle("Luyện dịch · Ngẫu nhiên · “Tôi muốn…”")).toBe("Luyện dịch · Ngẫu nhiên · “Tôi muốn…”");
  });
});
