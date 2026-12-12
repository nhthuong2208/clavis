import { describe, expect, it } from "vitest";
import { startOfNextStudyDay, startOfStudyDay } from "./day";
import { formatInterval, Rating, Scheduler, State } from "./scheduler";
import { buildQueue, requeue } from "./queue";
import { wordStatus } from "./status";

const now = new Date("2026-12-12T10:00:00Z");

describe("Scheduler", () => {
  it("creates JSON-safe new cards", async () => {
    const s = await Scheduler.create(0.9);
    const card = s.newCard(now);
    expect(card.state).toBe(State.New);
    expect(card.dueAt).toBe(now.toISOString());
    expect(JSON.parse(JSON.stringify(card))).toEqual(card);
  });

  it("reviews stored cards and previews 4 increasing intervals", async () => {
    const s = await Scheduler.create(0.9);
    const card = s.newCard(now);
    const preview = s.preview(card, now);
    expect(preview.map((p) => p.grade)).toEqual([1, 2, 3, 4]);
    const dues = preview.map((p) => p.due.getTime());
    expect([...dues].sort((a, b) => a - b)).toEqual(dues);
    expect(preview[0].label).toBe("1 ph");

    const good = s.review(card, Rating.Good, now);
    expect(good.card.reps).toBe(1);
    expect(good.card.state).not.toBe(State.New);
    expect(good.revlog.state).toBe(State.New);
    expect(good.elapsedDays).toBe(0);

    const later = new Date(good.due.getTime() + 3_600_000);
    const second = s.review(good.card, Rating.Good, later);
    expect(second.card.reps).toBe(2);
    expect(second.elapsedDays).toBeGreaterThan(0);
  });

  it("higher retention gives shorter intervals", async () => {
    const low = await Scheduler.create(0.85);
    const high = await Scheduler.create(0.95);
    const base = low.review(low.newCard(now), Rating.Good, now).card;
    const at = new Date(now.getTime() + 10 * 86_400_000);
    expect(high.review(base, Rating.Good, at).due.getTime()).toBeLessThan(
      low.review(base, Rating.Good, at).due.getTime(),
    );
  });
});

describe("formatInterval", () => {
  it("formats minutes, hours, days, months, years", () => {
    expect(formatInterval(30_000)).toBe("1 ph");
    expect(formatInterval(10 * 60_000)).toBe("10 ph");
    expect(formatInterval(3 * 3_600_000)).toBe("3 giờ");
    expect(formatInterval(3 * 86_400_000)).toBe("3 ngày");
    expect(formatInterval(60 * 86_400_000)).toBe("2 th");
    expect(formatInterval(548 * 86_400_000)).toBe("1,5 năm");
  });
});

describe("study day", () => {
  it("starts at 04:00 local time", () => {
    const lateNight = new Date(2026, 11, 13, 1, 30);
    expect(startOfStudyDay(lateNight)).toEqual(new Date(2026, 11, 12, 4));
    expect(startOfNextStudyDay(lateNight)).toEqual(new Date(2026, 11, 13, 4));
    expect(startOfStudyDay(new Date(2026, 11, 13, 9))).toEqual(new Date(2026, 11, 13, 4));
  });
});

const card = (id: string, word = id) => ({ id, word_id: word });

describe("buildQueue", () => {
  it("inserts one new word after every 4 reviews", () => {
    const due = ["r1", "r2", "r3", "r4", "r5", "r6"].map((id) => card(id));
    const fresh = ["n1", "n2", "n3"].map((id) => card(id));
    const queue = buildQueue({ due, fresh, reviewedTodayWordIds: new Set(), newLimit: 15, reviewLimit: 200 });
    expect(queue.map((c) => c.id)).toEqual(["r1", "r2", "r3", "r4", "n1", "r5", "r6", "n2", "n3"]);
  });

  it("buries siblings: one card per word, none for words reviewed today", () => {
    const due = [card("a-recall", "a"), card("b-recall", "b"), card("a-cloze", "a")];
    const fresh = [card("c", "c"), card("b-new", "b")];
    const queue = buildQueue({
      due,
      fresh,
      reviewedTodayWordIds: new Set(["b"]),
      newLimit: 15,
      reviewLimit: 200,
    });
    expect(queue.map((c) => c.id)).toEqual(["a-recall", "c"]);
  });

  it("respects the new and total limits", () => {
    const due = ["r1", "r2", "r3"].map((id) => card(id));
    const fresh = ["n1", "n2", "n3"].map((id) => card(id));
    const limitedNew = buildQueue({ due, fresh, reviewedTodayWordIds: new Set(), newLimit: 1, reviewLimit: 200 });
    expect(limitedNew.map((c) => c.id)).toEqual(["r1", "r2", "r3", "n1"]);
    const limitedTotal = buildQueue({ due, fresh, reviewedTodayWordIds: new Set(), newLimit: 15, reviewLimit: 4 });
    expect(limitedTotal.map((c) => c.id)).toEqual(["r1", "r2", "r3", "n1"]);
    expect(buildQueue({ due, fresh, reviewedTodayWordIds: new Set(), newLimit: 5, reviewLimit: 0 })).toEqual([]);
  });
});

describe("requeue", () => {
  const rest = ["b", "c", "d", "e"].map((id) => card(id));
  const a = card("a");

  it("puts Again after 3 other cards", () => {
    expect(requeue(rest, a, Rating.Again, now, now).map((c) => c.id)).toEqual(["b", "c", "d", "a", "e"]);
    expect(requeue([card("b")], a, Rating.Again, now, now).map((c) => c.id)).toEqual(["b", "a"]);
  });

  it("appends cards in a short learning step, drops the rest", () => {
    const in10m = new Date(now.getTime() + 10 * 60_000);
    const in4d = new Date(now.getTime() + 4 * 86_400_000);
    expect(requeue(rest, a, Rating.Good, in10m, now).at(-1)?.id).toBe("a");
    expect(requeue(rest, a, Rating.Good, in4d, now).map((c) => c.id)).toEqual(["b", "c", "d", "e"]);
  });
});

describe("wordStatus", () => {
  const c = (card_type: string, state: number, stability: number) => ({ card_type, fsrs: { state, stability } });
  it("follows the PLAN thresholds", () => {
    expect(wordStatus([c("recognize", State.New, 0)])).toBe("new");
    expect(wordStatus([c("recognize", State.Review, 30)])).toBe("learning");
    expect(wordStatus([c("recognize", State.Review, 10), c("recall", State.Review, 8)])).toBe("remembering");
    expect(wordStatus([c("recognize", State.Review, 30), c("recall", State.Review, 21)])).toBe("mastered");
    expect(wordStatus([c("recognize", State.Review, 30), c("recall", State.Review, 5)])).toBe("learning");
  });
});
