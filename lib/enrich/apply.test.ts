import { describe, expect, it } from "vitest";
import type { EnrichItem } from "@/lib/ai/prompts/enrich";
import { buildEnrichUpdates, cleanReading, hskLevel } from "./apply";

const word = (id: string, term: string, extra: Record<string, unknown> = {}) => ({
  id,
  term,
  reading: "zhùyì",
  meaning_vi: null as string | null,
  pos: null,
  level: null,
  extra,
  note: null,
});

const item = (over: Partial<EnrichItem> = {}): EnrichItem => ({
  term: "注意",
  reading: "zhù yì",
  han_viet: "Chú Ý",
  meaning_vi: "chú ý, để ý",
  pos: "động từ",
  hsk: 3,
  chunks: [
    { zh: "引起注意", py: "yǐnqǐ zhùyì", vi: "thu hút sự chú ý" },
    { zh: "注意安全", py: "zhùyì ānquán", vi: "chú ý an toàn" },
  ],
  examples: [{ zh: "过马路要注意安全。", py: "…", vi: "Qua đường phải chú ý an toàn." }],
  note: "Khác 小心: …",
  ...over,
});

describe("buildEnrichUpdates", () => {
  it("fills empty fields, prefers AI pinyin, and builds AI contexts", () => {
    const { updates, contexts, missing } = buildEnrichUpdates([word("w1", "注意")], [item()]);
    expect(missing).toEqual([]);
    expect(updates[0].patch).toMatchObject({
      reading: "zhù yì",
      meaning_vi: "chú ý, để ý",
      pos: "động từ",
      level: "HSK3",
      extra: { han_viet: "chú ý" },
      enriched: true,
    });
    expect(contexts.map((c) => c.kind)).toEqual(["chunk", "chunk", "example"]);
    expect(contexts.every((c) => c.source === "ai" && c.word_id === "w1")).toBe(true);
  });

  it("keeps what the user already wrote", () => {
    const w = { ...word("w1", "注意", { han_viet: "chú ý" }), meaning_vi: "để ý", note: "ghi chú của tôi" };
    const { updates } = buildEnrichUpdates([w], [item({ han_viet: "x" })]);
    expect(updates[0].patch.meaning_vi).toBe("để ý");
    expect(updates[0].patch.note).toBe("ghi chú của tôi");
    expect(updates[0].patch.extra.han_viet).toBe("chú ý");
  });

  it("matches by normalised term and reports missing words", () => {
    const { updates, missing } = buildEnrichUpdates(
      [word("w1", "注意"), word("w2", "认识")],
      [item({ term: " 註意 " })],
    );
    expect(updates.map((u) => u.id)).toEqual(["w1"]);
    expect(missing).toEqual(["w2"]);
  });

  it("skips contexts duplicating user ones and caps counts", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ zh: `注意${"一二三四五六"[i]}`, py: "", vi: "" }));
    const { contexts } = buildEnrichUpdates([word("w1", "注意")], [item({ chunks: many })], [
      { word_id: "w1", text: "注意一" },
    ]);
    expect(contexts.filter((c) => c.kind === "chunk").map((c) => c.text)).toEqual(["注意二", "注意三", "注意四", "注意五"]);
  });

  it("falls back to the existing reading when the AI one is not pinyin", () => {
    const { updates } = buildEnrichUpdates([word("w1", "注意")], [item({ reading: "chú ý" })]);
    expect(updates[0].patch.reading).toBe("zhùyì");
  });
});

describe("helpers", () => {
  it("converts tone numbers and validates HSK levels", () => {
    expect(cleanReading("zhu4yi4")).toBe("zhùyì");
    expect(cleanReading("")).toBeNull();
    expect(hskLevel(4)).toBe("HSK4");
    expect(hskLevel(0)).toBeNull();
    expect(hskLevel(null)).toBeNull();
  });
});
