import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HSK_LAST_ORDER, HSK_LEVEL_SIZE, HSK_LEVELS, HSK_TOTAL } from "./levels";
import { groupHskRows, parseHskCsv } from "./parse";

const csv = readFileSync(new URL("../../data/hsk/hsk30-2025.csv", import.meta.url), "utf8");
const rows = parseHskCsv(csv);
const entries = groupHskRows(rows);

describe("HSK 3.0 data file", () => {
  it("has 11 000 numbered rows", () => {
    expect(rows).toHaveLength(HSK_TOTAL);
    expect(rows.map((r) => r.order)).toEqual(Array.from({ length: HSK_TOTAL }, (_, i) => i + 1));
  });

  it("has the official count per level, in contiguous number ranges", () => {
    for (const level of HSK_LEVELS) {
      const inLevel = rows.filter((r) => r.level === level);
      expect(inLevel, level).toHaveLength(HSK_LEVEL_SIZE[level]);
      expect(Math.max(...inLevel.map((r) => r.order))).toBe(HSK_LAST_ORDER[level]);
    }
    expect(HSK_LAST_ORDER["7-9"]).toBe(HSK_TOTAL);
  });

  it("keeps the main level and the extra levels in brackets", () => {
    const hao = rows.find((r) => r.order === 71)!;
    expect(hao).toMatchObject({ term: "好", level: "1", alsoLevels: ["2", "4"] });
  });

  it("strips homograph digits", () => {
    expect(rows.filter((r) => /\d/.test(r.term))).toHaveLength(0);
    expect(rows.filter((r) => r.term === "本").map((r) => r.order).length).toBe(2);
  });
});

describe("groupHskRows", () => {
  it("creates one entry per term (10 896)", () => {
    expect(entries).toHaveLength(10_896);
    expect(new Set(entries.map((e) => e.term)).size).toBe(entries.length);
  });

  it("merges polyphones: lowest level/number wins, other readings kept", () => {
    const de = entries.find((e) => e.term === "得")!;
    expect(de).toMatchObject({ reading: "de", hsk_level: "2", hsk_order: 333 });
    expect(de.extra.readings).toEqual(["dé", "děi"]);
    expect(de.extra.hsk_entries?.map((x) => x.order)).toEqual([333, 583, 587]);

    const xing = entries.find((e) => e.term === "行")!;
    expect(xing).toMatchObject({ reading: "xíng", hsk_level: "3" });
    expect(xing.extra.readings).toEqual(["háng"]);
  });

  it("homographs with the same reading have no extra readings", () => {
    const ben = entries.find((e) => e.term === "本")!;
    expect(ben.extra.readings).toBeUndefined();
    expect(ben.extra.hsk_entries).toHaveLength(2);
  });

  it("splits a/b spellings into variants", () => {
    const shei = entries.find((e) => e.term === "谁")!;
    expect(shei.reading).toBe("shéi");
    expect(shei.extra.variants).toEqual(["shuí"]);
  });

  it("single-row words carry no extra keys", () => {
    expect(entries.find((e) => e.term === "爸爸")!.extra).toEqual({});
  });

  it("rejects a malformed file", () => {
    expect(() => parseHskCsv("a,b\n1,2")).toThrow(/header/);
    expect(() => parseHskCsv("No.,级别,词语,拼音,词性\n1,十级,爱,ài,动")).toThrow(/unknown level/);
  });
});
