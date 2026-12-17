import { describe, expect, it } from "vitest";
import { Rating, State } from "@/lib/srs/scheduler";
import {
  FAST_MS,
  SIMILAR,
  assembleTiles,
  autoGrade,
  chooseOptions,
  confusedPairs,
  withConfusions,
  writeModeFor,
  type SimilarMap,
} from "./exercise";

/** Deterministic PRNG so every run checks the same shuffles. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const card = (state: State, stability: number) => ({ state, stability });

describe("writeModeFor (PLAN §11.4)", () => {
  it("gets harder as stability grows", () => {
    expect(writeModeFor(card(State.New, 0))).toBe("choose");
    expect(writeModeFor(card(State.Review, 2.9))).toBe("choose");
    expect(writeModeFor(card(State.Review, 3))).toBe("assemble");
    expect(writeModeFor(card(State.Review, 9.9))).toBe("assemble");
    expect(writeModeFor(card(State.Review, 10))).toBe("type");
    expect(writeModeFor(card(State.Review, 29))).toBe("type");
    expect(writeModeFor(card(State.Review, 30))).toBe("handwrite");
    expect(writeModeFor(card(State.Relearning, 120))).toBe("handwrite");
  });
  it("falls back to typing when a character has no stroke data", () => {
    expect(writeModeFor(card(State.Review, 45), false)).toBe("type");
    expect(writeModeFor(card(State.Review, 5), false)).toBe("assemble");
  });
});

describe("autoGrade", () => {
  const base = { mistakes: 0, usedHint: false, gaveUp: false, ms: 3000 };
  it("right first time and fast = Easy, slower = Good", () => {
    expect(autoGrade(base)).toBe(Rating.Easy);
    expect(autoGrade({ ...base, ms: FAST_MS + 1 })).toBe(Rating.Good);
  });
  it("1–2 mistakes or a hint = Hard", () => {
    expect(autoGrade({ ...base, mistakes: 1 })).toBe(Rating.Hard);
    expect(autoGrade({ ...base, mistakes: 2, ms: 20000 })).toBe(Rating.Hard);
    expect(autoGrade({ ...base, usedHint: true })).toBe(Rating.Hard);
  });
  it("3+ mistakes or giving up = Again", () => {
    expect(autoGrade({ ...base, mistakes: 3 })).toBe(Rating.Again);
    expect(autoGrade({ ...base, gaveUp: true })).toBe(Rating.Again);
  });
});

describe("chooseOptions", () => {
  it("offers look-alike characters (待 → 持/特…)", () => {
    const options = chooseOptions("待", { random: seeded(1) });
    expect(options).toHaveLength(4);
    expect(options).toContain("待");
    for (const o of options.filter((o) => o !== "待")) expect(SIMILAR["待"]).toContain(o);
  });
  it("changes exactly one character of a longer word", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const options = chooseOptions("等待", { random: seeded(seed) });
      expect(options).toContain("等待");
      for (const o of options.filter((o) => o !== "等待")) {
        expect([...o]).toHaveLength(2);
        expect(confusedPairs("等待", o)).toHaveLength(1);
      }
    }
  });
  it("never repeats or includes the answer as a distractor, even without similarity data", () => {
    const tiny: SimilarMap = { 我: [], 你: [], 他: [], 她: [], 们: [] };
    for (let seed = 1; seed <= 50; seed++) {
      for (const term of ["我", "你们", "已", "一心一意"]) {
        const options = chooseOptions(term, { random: seeded(seed), similar: seed % 2 ? tiny : SIMILAR });
        expect(new Set(options).size).toBe(options.length);
        expect(options.filter((o) => o === term)).toHaveLength(1);
        expect(options.length).toBe(4);
      }
    }
  });
});

describe("assembleTiles", () => {
  it("has 8–12 tiles: every character of the word plus distractors that are not in it", () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const term of ["待", "等待", "一心一意", "中华人民共和国"]) {
        const tiles = assembleTiles(term, { random: seeded(seed) });
        expect(tiles.length).toBeGreaterThanOrEqual(8);
        expect(tiles.length).toBeLessThanOrEqual(12);
        for (const c of term) expect(tiles).toContain(c);
        const extra = tiles.filter((t) => !term.includes(t));
        expect(extra.length).toBe(tiles.length - [...term].length);
        expect(new Set(extra).size).toBe(extra.length);
      }
    }
  });
});

describe("confusions", () => {
  it("records the differing characters and counts repeats", () => {
    expect(confusedPairs("已经", "己经")).toEqual([{ right: "已", wrong: "己" }]);
    const t1 = new Date("2026-12-18T01:00:00Z");
    const t2 = new Date("2026-12-18T02:00:00Z");
    const once = withConfusions(undefined, [{ right: "已", wrong: "己" }], t1);
    const twice = withConfusions(once, [{ right: "已", wrong: "己" }, { right: "待", wrong: "持" }], t2);
    expect(twice).toEqual([
      { right: "已", wrong: "己", n: 2, at: t2.toISOString() },
      { right: "待", wrong: "持", n: 1, at: t2.toISOString() },
    ]);
  });
});
