import { describe, expect, it } from "vitest";
import { normalizeTerm, numericToToneMarks, plainPinyin, searchKey, toPinyin } from "./zh";

describe("normalizeTerm", () => {
  it("converts traditional to simplified", () => {
    expect(normalizeTerm("認識")).toBe("认识");
    expect(normalizeTerm("乾淨")).toBe("干净");
  });
  it("trims non-Han characters at the edges and inner spaces", () => {
    expect(normalizeTerm("  1. 注意！ ")).toBe("注意");
    expect(normalizeTerm("注 意")).toBe("注意");
  });
});

describe("pinyin helpers", () => {
  it("returns dictionary pinyin without tone sandhi", () => {
    expect(toPinyin("注意")).toBe("zhùyì");
    expect(toPinyin("一个")).toBe("yīgè");
    expect(toPinyin("不对")).toBe("bùduì");
  });
  it("keeps spaces for long phrases", () => {
    expect(toPinyin("引起大家注意")).toBe("yǐn qǐ dà jiā zhù yì");
  });
  it("converts tone numbers", () => {
    expect(numericToToneMarks("zhu4yi4")).toBe("zhùyì");
    expect(numericToToneMarks("zhu4 yi4")).toBe("zhù yì");
    expect(numericToToneMarks("nv3")).toBe("nǚ");
    expect(numericToToneMarks("zhùyì")).toBe("zhùyì");
  });
  it("produces plain keys for search", () => {
    expect(plainPinyin("Zhù yì")).toBe("zhuyi");
    expect(plainPinyin("nǚ")).toBe("nu");
    expect(searchKey("Chú  Ý, để ý")).toBe("chu y, de y");
  });
});
