import { startOfStudyDay } from "@/lib/srs/day";

const DAY = 86_400_000;

/** Study-day key (local date of the 04:00 day start), e.g. "2026-12-13". */
export function studyDayKey(date: Date) {
  const s = startOfStudyDay(date);
  return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}-${String(s.getDate()).padStart(2, "0")}`;
}

/** Start of the study day `offset` days from the one containing `now` (DST-safe). */
function dayStart(now: Date, offset: number) {
  const s = startOfStudyDay(now);
  s.setDate(s.getDate() + offset);
  return s;
}

export type DayCount = { key: string; date: Date; count: number };

/** Reviews per study day for the last `days` days, oldest first (today last). */
export function dailyReviewCounts(reviewedAt: string[], now: Date, days = 14): DayCount[] {
  const counts = new Map<string, number>();
  for (const t of reviewedAt) {
    const k = studyDayKey(new Date(t));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = dayStart(now, i - days + 1);
    const key = studyDayKey(date);
    return { key, date, count: counts.get(key) ?? 0 };
  });
}

/**
 * Consecutive study days with at least one review, ending today — or yesterday when
 * nothing has been reviewed yet today (the streak is still alive until the day ends).
 */
export function studyStreak(reviewedAt: string[], now: Date) {
  const days = new Set(reviewedAt.map((t) => studyDayKey(new Date(t))));
  let offset = days.has(studyDayKey(now)) ? 0 : -1;
  let streak = 0;
  while (days.has(studyDayKey(dayStart(now, offset)))) {
    streak++;
    offset--;
  }
  return { streak, reviewedToday: days.has(studyDayKey(now)) };
}

type ForecastCard = { due: string; card_type: string; suspended: boolean; fsrs: { state: number } };

/**
 * Due reviews per study day for the next `days` days (index 0 = today, overdue included).
 * New `recognize` cards are excluded: they enter via the daily new-word limit, not by date.
 */
export function reviewForecast(cards: ForecastCard[], now: Date, days = 7, cardTypes?: string[]): DayCount[] {
  const buckets = Array.from({ length: days }, (_, i) => {
    const date = dayStart(now, i);
    return { key: studyDayKey(date), date, count: 0 };
  });
  const end = dayStart(now, days).getTime();
  for (const c of cards) {
    if (c.suspended || (c.card_type === "recognize" && c.fsrs.state === 0)) continue;
    if (cardTypes && !cardTypes.includes(c.card_type)) continue;
    const due = new Date(c.due).getTime();
    if (due >= end) continue;
    const idx = due < buckets[0].date.getTime() + DAY ? 0 : buckets.findIndex((b, i) => due < (buckets[i + 1]?.date.getTime() ?? end));
    if (idx >= 0) buckets[idx].count++;
  }
  return buckets;
}

/** Stable pick for the day (same word all day, changes at 04:00). */
export function pickOfTheDay<T>(items: T[], now: Date): T | null {
  if (items.length === 0) return null;
  let h = 2166136261;
  for (const ch of studyDayKey(now)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return items[(h >>> 0) % items.length];
}
