import { describe, expect, it } from "vitest";
import { clozeExamples, maskTerm, pickContext, qualifyingContextTypes, sameHan, usableChunks } from "./context-cards";

const ex = (text: string) => ({ kind: "example", text, translation_vi: "dịch" });
const ch = (text: string, vi: string | null = "nghĩa") => ({ kind: "chunk", text, translation_vi: vi });

describe("context cards", () => {
  it("needs an example containing the term for cloze, a translated chunk for chunk", () => {
    expect(qualifyingContextTypes("注意", [ex("过马路要注意安全。"), ch("引起注意")])).toEqual(["cloze", "chunk", "listen"]);
    expect(qualifyingContextTypes("注意", [ex("他很小心。"), ch("引起注意", null)])).toEqual(["listen"]);
    expect(clozeExamples("注意", [ex("注意！"), ex("小心")])).toHaveLength(1);
    expect(usableChunks([ch("引起注意", "  ")])).toHaveLength(0);
  });

  it("masks every occurrence of the term", () => {
    expect(maskTerm("注意，注意安全", "注意")).toBe("____，____安全");
  });

  it("rotates contexts by reps", () => {
    expect(pickContext(["a", "b", "c"], 0)).toBe("a");
    expect(pickContext(["a", "b", "c"], 4)).toBe("b");
    expect(pickContext([], 1)).toBeNull();
  });

  it("compares typed answers by Han characters only", () => {
    expect(sameHan(" 引起 注意。", "引起注意")).toBe(true);
    expect(sameHan("引起註意", "引起注意")).toBe(true);
    expect(sameHan("引起", "引起注意")).toBe(false);
    expect(sameHan("", "")).toBe(false);
  });
});
