import { Rating, type Grade } from "./scheduler";

export type QueueCard = { id: string; word_id: string };

/** Insert one new word after this many review cards (PLAN §4.2). */
export const NEW_EVERY = 4;
/** "Again" brings the card back after this many other cards in the same session. */
export const AGAIN_GAP = 3;
/** Cards due again within this window (learning steps) come back in the same session. */
export const LEARN_AHEAD_MS = 20 * 60_000;

export type BuildQueueInput<T extends QueueCard> = {
  /** Due review/learning cards, sorted by due ascending. */
  due: T[];
  /** New `recognize` cards, in the order they should be introduced. */
  fresh: T[];
  /** Words that already had a card reviewed today (bury siblings). */
  reviewedTodayWordIds: Set<string>;
  /** New words still allowed today. */
  newLimit: number;
  /** Total reviews (incl. new) still allowed today. */
  reviewLimit: number;
};

/**
 * Builds today's queue:
 * - at most one card per word per day (siblings are buried),
 * - due cards first by due date, capped by the daily review limit,
 * - one new word after every NEW_EVERY reviews, capped by the daily new limit.
 */
export function buildQueue<T extends QueueCard>(input: BuildQueueInput<T>): T[] {
  const usedWords = new Set(input.reviewedTodayWordIds);
  const reviewLimit = Math.max(0, input.reviewLimit);

  const reviews: T[] = [];
  for (const card of input.due) {
    if (reviews.length >= reviewLimit) break;
    if (usedWords.has(card.word_id)) continue;
    usedWords.add(card.word_id);
    reviews.push(card);
  }

  const newLimit = Math.max(0, Math.min(input.newLimit, reviewLimit - reviews.length));
  const fresh: T[] = [];
  for (const card of input.fresh) {
    if (fresh.length >= newLimit) break;
    if (usedWords.has(card.word_id)) continue;
    usedWords.add(card.word_id);
    fresh.push(card);
  }

  const queue: T[] = [];
  let r = 0;
  let n = 0;
  while (r < reviews.length || n < fresh.length) {
    for (let i = 0; i < NEW_EVERY && r < reviews.length; i++) queue.push(reviews[r++]);
    if (n < fresh.length) queue.push(fresh[n++]);
  }
  return queue;
}

/**
 * Where a just-rated card goes next. `rest` is the queue without the current card.
 * - Again → back after AGAIN_GAP other cards,
 * - due again within LEARN_AHEAD_MS (learning step) → end of the queue,
 * - otherwise it's done for today.
 */
export function requeue<T extends QueueCard>(rest: T[], updated: T, grade: Grade, due: Date, now: Date): T[] {
  if (grade === Rating.Again) {
    const next = [...rest];
    next.splice(Math.min(AGAIN_GAP, next.length), 0, updated);
    return next;
  }
  if (due.getTime() - now.getTime() <= LEARN_AHEAD_MS) return [...rest, updated];
  return rest;
}
