import { describe, expect, it } from "vitest";
import type { CardType, WordListStatus } from "@/lib/db/types";
import { isSeededCard, knownCard, knownDueDays, KNOWN_MAX_DAYS, KNOWN_MIN_DAYS } from "./known";
import { Rating, Scheduler, State, type StoredFsrsCard } from "./scheduler";
import { planStatusChange } from "./status-change";

const now = new Date("2026-12-13T10:00:00Z");
const DAY = 86_400_000;

async function setup() {
  const scheduler = await Scheduler.create();
  let n = 0;
  const card = (word_id: string, card_type: CardType, fsrs: StoredFsrsCard, suspended = false) => ({
    id: `c${++n}`,
    word_id,
    card_type,
    fsrs,
    due: fsrs.dueAt,
    suspended,
  });
  const reviewed = scheduler.review(scheduler.newCard(now), Rating.Good, now).card;
  return { scheduler, card, reviewed };
}

const w = (id: string, status: WordListStatus) => ({ id, status });

describe("planStatusChange", () => {
  it("a word practised only in Luyện chữ still gets known cards (write cards don't count as reviews)", async () => {
    const { scheduler, card, reviewed } = await setup();
    const plan = planStatusChange([w("a", "catalog")], [card("a", "write", reviewed)], "known", { scheduler, now });
    expect(plan.insert.map((c) => c.card_type)).toEqual(["recognize", "recall"]);
  });

  it("catalog → learning creates one new recognize card", async () => {
    const { scheduler } = await setup();
    const plan = planStatusChange([w("a", "catalog")], [], "learning", { scheduler, now });
    expect(plan.words).toEqual([{ id: "a", from: "catalog" }]);
    expect(plan.insert).toHaveLength(1);
    expect(plan.insert[0]).toMatchObject({ word_id: "a", card_type: "recognize" });
    expect(plan.insert[0].fsrs.state).toBe(State.New);
  });

  it("catalog → known creates recognize + recall as Easy, due 14–28 days out on different days", async () => {
    const { scheduler } = await setup();
    for (let i = 0; i < 30; i++) {
      const plan = planStatusChange([w("a", "catalog")], [], "known", { scheduler, now });
      expect(plan.insert.map((c) => c.card_type)).toEqual(["recognize", "recall"]);
      const days = plan.insert.map((c) => Math.round((new Date(c.due).getTime() - now.getTime()) / DAY));
      for (const d of days) {
        expect(d).toBeGreaterThanOrEqual(KNOWN_MIN_DAYS);
        expect(d).toBeLessThanOrEqual(KNOWN_MAX_DAYS);
      }
      expect(days[0]).not.toBe(days[1]);
      for (const c of plan.insert) {
        expect(c.fsrs.state).toBe(State.Review);
        expect(c.fsrs.reps).toBe(1);
        expect(c.fsrs.dueAt).toBe(c.due);
        expect(isSeededCard(c.fsrs)).toBe(true);
      }
    }
  });

  it("known on a word with a still-new recognize card rewrites it (undo keeps the old state)", async () => {
    const { scheduler, card } = await setup();
    const fresh = card("a", "recognize", scheduler.newCard(now));
    const plan = planStatusChange([w("a", "learning")], [fresh], "known", { scheduler, now });
    expect(plan.replace).toHaveLength(1);
    expect(plan.replace[0].prev.fsrs).toBe(fresh.fsrs);
    expect(plan.insert.map((c) => c.card_type)).toEqual(["recall"]);
  });

  it("known on a word with real reviews only changes the status", async () => {
    const { scheduler, card, reviewed } = await setup();
    const plan = planStatusChange([w("a", "learning")], [card("a", "recognize", reviewed)], "known", { scheduler, now });
    expect(plan).toMatchObject({ words: [{ id: "a", from: "learning" }], insert: [], replace: [], suspend: [], unsuspend: [] });
  });

  it("catalog / ignored suspend every active card; going back un-suspends them", async () => {
    const { scheduler, card, reviewed } = await setup();
    const cards = [card("a", "recognize", reviewed), card("a", "recall", reviewed), card("a", "cloze", reviewed, true)];
    const off = planStatusChange([w("a", "learning")], cards, "ignored", { scheduler, now });
    expect(off.suspend).toEqual(["c1", "c2"]);
    expect(off.insert).toEqual([]);
    const suspended = cards.map((c) => ({ ...c, suspended: true }));
    const on = planStatusChange([w("a", "ignored")], suspended, "learning", { scheduler, now });
    expect(on.unsuspend).toEqual(["c1", "c2", "c3"]);
    expect(on.insert).toEqual([]);
  });

  it("skips words already in the target status", async () => {
    const { scheduler } = await setup();
    const plan = planStatusChange([w("a", "known"), w("b", "catalog")], [], "known", { scheduler, now });
    expect(plan.words.map((x) => x.id)).toEqual(["b"]);
  });
});

describe("known cards", () => {
  it("knownDueDays covers the whole window", () => {
    expect(knownDueDays(() => 0)).toBe(KNOWN_MIN_DAYS);
    expect(knownDueDays(() => 0.999999)).toBe(KNOWN_MAX_DAYS);
  });

  it("the seeded flag disappears after the first real review", async () => {
    const scheduler = await Scheduler.create();
    const card = knownCard(scheduler, now, 20);
    const next = scheduler.review(card, Rating.Good, new Date(now.getTime() + 20 * DAY)).card;
    expect(isSeededCard(next)).toBe(false);
    expect(next.reps).toBe(2);
  });
});
