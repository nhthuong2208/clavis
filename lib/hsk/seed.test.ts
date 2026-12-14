import { describe, expect, it } from "vitest";
import { groupHskRows, type HskRow } from "./parse";
import { planSeed, type SeedExistingWord } from "./seed";

const rows: HskRow[] = [
  { order: 1, level: "1", alsoLevels: [], term: "爱", reading: "ài", pos: "动" },
  { order: 2, level: "1", alsoLevels: [], term: "八", reading: "bā", pos: "数" },
  { order: 333, level: "2", alsoLevels: [], term: "得", reading: "de", pos: "助" },
  { order: 583, level: "3", alsoLevels: [], term: "得", reading: "dé", pos: "动" },
];
const entries = groupHskRows(rows);

/** Applies a plan to an in-memory table, the way the seed script writes it. */
function apply(table: SeedExistingWord[], plan: ReturnType<typeof planSeed>) {
  const next = table.map((w) => ({ ...w }));
  for (const u of plan.updates) Object.assign(next.find((w) => w.id === u.id)!, u.patch);
  for (const ins of plan.inserts) next.push({ id: `new-${ins.term}`, ...ins });
  return next;
}

const userWord = {
  id: "u1",
  term: "爱",
  reading: "ài",
  pos: null,
  level: null,
  extra: { han_viet: "ÁI" },
  hsk_level: null,
  hsk_order: null,
  status: "learning",
  meaning_vi: "yêu",
  note: "ghi chú",
} satisfies SeedExistingWord & Record<string, unknown>;

describe("planSeed", () => {
  it("inserts missing words as catalog and tags existing ones with their HSK data", () => {
    const plan = planSeed(entries, [userWord]);
    expect(plan.inserts.map((i) => [i.term, i.status, i.hsk_level])).toEqual([
      ["八", "catalog", "1"],
      ["得", "catalog", "2"],
    ]);
    expect(plan.inserts[1].extra).toMatchObject({ readings: ["dé"] });
    expect(plan.updates).toEqual([
      { id: "u1", term: "爱", patch: { hsk_level: "1", hsk_order: 1, pos: "动", level: "HSK1" } },
    ]);
  });

  it("never overwrites status, meaning, note, an edited reading or non-HSK extra keys", () => {
    const edited = { ...userWord, reading: "ai4 (sửa)", pos: "động từ", level: "HSK2" };
    const [update] = planSeed(entries, [edited]).updates;
    expect(update.patch).toEqual({ hsk_level: "1", hsk_order: 1 });
    const after = apply([edited], planSeed(entries, [edited]))[0] as typeof edited;
    expect(after).toMatchObject({ status: "learning", meaning_vi: "yêu", note: "ghi chú", reading: "ai4 (sửa)" });
    expect(after.extra).toEqual({ han_viet: "ÁI" });
  });

  it("a second run changes nothing", () => {
    const once = apply([userWord], planSeed(entries, [userWord]));
    const again = planSeed(entries, once);
    expect(again).toEqual({ inserts: [], updates: [] });
    expect(once).toHaveLength(3);
  });

  it("keeps fields the learner filled in after seeding", () => {
    const once = apply([], planSeed(entries, []));
    const studied = once.map((w) => (w.term === "八" ? { ...w, reading: "bā (đã sửa)", extra: { ...w.extra, han_viet: "BÁT" } } : w));
    expect(planSeed(entries, studied)).toEqual({ inserts: [], updates: [] });
  });

  it("refreshes the HSK extra keys when the list changes", () => {
    const once = apply([], planSeed(entries, []));
    const plan = planSeed(groupHskRows(rows.slice(0, 3)), once);
    expect(plan.updates).toEqual([{ id: "new-得", term: "得", patch: { extra: {} } }]);
  });
});
