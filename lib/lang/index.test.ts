import { describe, expect, it } from "vitest";
import { getLanguagePack } from "./index";

describe("language packs", () => {
  it("serves the Chinese pack by default and for unknown codes", () => {
    const zh = getLanguagePack("zh");
    expect(zh.normalizeTerm(" 註意 ")).toBe("注意");
    expect(zh.toReading("注意")).toBe("zhùyì");
    expect(zh.plainReading("zhùyì")).toBe("zhuyi");
    expect(zh.hasScript("abc 学")).toBe(true);
    expect(getLanguagePack("xx").code).toBe("zh");
    expect(getLanguagePack(null).code).toBe("zh");
  });
});
