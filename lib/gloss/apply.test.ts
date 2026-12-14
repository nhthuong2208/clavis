import { describe, expect, it } from "vitest";
import { glossPatches } from "./apply";

describe("glossPatches", () => {
  it("fills only empty meaning / Hán Việt and reports words the model skipped", () => {
    const words = [
      { id: "a", term: "注意", meaning_vi: null, extra: { readings: ["x"] } },
      { id: "b", term: "爱", meaning_vi: "yêu (của tôi)", extra: { han_viet: "ái" } },
      { id: "c", term: "八", meaning_vi: null, extra: null },
    ];
    const { patches, missing } = glossPatches(words, {
      items: [
        { term: "注意", meaning_vi: " chú ý; để ý ", han_viet: "Chú Ý" },
        { term: "爱", meaning_vi: "yêu", han_viet: "ái" },
      ],
    });
    expect(patches).toEqual([{ id: "a", patch: { meaning_vi: "chú ý; để ý", extra: { readings: ["x"], han_viet: "chú ý" } } }]);
    expect(missing).toEqual(["c"]);
  });
});
