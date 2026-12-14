import { Rating, type Scheduler, type StoredFsrsCard } from "./scheduler";

/** PLAN §10.4: first review of a word marked "known" lands 14–28 days out. */
export const KNOWN_MIN_DAYS = 14;
export const KNOWN_MAX_DAYS = 28;

/**
 * A card created by marking a word "known" (not by a real review). ts-fsrs drops unknown
 * fields, so the flag disappears at the first real review.
 */
export type SeededFsrsCard = StoredFsrsCard & { seeded: true };

export function isSeededCard(card: object | null | undefined) {
  return (card as { seeded?: unknown } | null | undefined)?.seeded === true;
}

/** Days until the first review: uniform in [KNOWN_MIN_DAYS, KNOWN_MAX_DAYS]. */
export function knownDueDays(random: () => number = Math.random) {
  const span = KNOWN_MAX_DAYS - KNOWN_MIN_DAYS + 1;
  return KNOWN_MIN_DAYS + Math.min(span - 1, Math.floor(random() * span));
}

/**
 * FSRS state of a new card rated Easy now (the scheduler's own result), with the first due
 * date moved `days` days ahead so a batch of known words is spread out.
 */
export function knownCard(scheduler: Scheduler, now: Date, days: number): SeededFsrsCard {
  const { card } = scheduler.review(scheduler.newCard(now), Rating.Easy, now);
  const due = new Date(now);
  due.setDate(due.getDate() + days);
  return { ...card, dueAt: due.toISOString(), scheduledDays: days, seeded: true };
}

/** Two different days in the window, so `recognize` and `recall` don't fall on the same day. */
export function knownDuePair(random: () => number = Math.random): [number, number] {
  const a = knownDueDays(random);
  let b = knownDueDays(random);
  if (b === a) b = a < KNOWN_MAX_DAYS ? a + 1 : a - 1;
  return [a, b];
}
