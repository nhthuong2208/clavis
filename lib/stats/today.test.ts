import { describe, expect, it } from "vitest";
import { dailyReviewCounts, pickOfTheDay, reviewForecast, studyDayKey, studyStreak } from "./today";

// Local times: the study day starts at 04:00.
const at = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();
const now = new Date(2026, 11, 13, 10); // 13 Dec, 10:00

describe("study day stats", () => {
  it("counts reviews before 04:00 on the previous day", () => {
    expect(studyDayKey(new Date(2026, 11, 13, 2))).toBe("2026-12-12");
    const counts = dailyReviewCounts([at(13), at(13, 2), at(12), at(1)], now, 3);
    expect(counts.map((c) => [c.key, c.count])).toEqual([
      ["2026-12-11", 0],
      ["2026-12-12", 2],
      ["2026-12-13", 1],
    ]);
  });

  it("computes the streak, keeping it alive before today's first review", () => {
    expect(studyStreak([at(13), at(12), at(11), at(9)], now)).toEqual({ streak: 3, reviewedToday: true });
    expect(studyStreak([at(12), at(11)], now)).toEqual({ streak: 2, reviewedToday: false });
    expect(studyStreak([at(10)], now).streak).toBe(0);
  });

  it("forecasts due reviews by day, overdue in today, new recognize cards excluded", () => {
    const card = (due: string, state = 2, card_type = "recognize") => ({ due, card_type, suspended: false, fsrs: { state } });
    const f = reviewForecast(
      [card(at(10)), card(at(13, 20)), card(at(14, 3)), card(at(15)), card(at(14), 0), card(at(14), 0, "recall"), card(at(30))],
      now,
      3,
    );
    expect(f.map((d) => d.count)).toEqual([3, 1, 1]);
  });

  it("picks the same item all day", () => {
    const items = ["a", "b", "c", "d", "e"];
    expect(pickOfTheDay(items, new Date(2026, 11, 13, 5))).toBe(pickOfTheDay(items, new Date(2026, 11, 14, 3)));
    expect(pickOfTheDay([], now)).toBeNull();
  });
});
