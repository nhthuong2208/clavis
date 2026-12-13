import {
  DefaultScheduler,
  Rating,
  State,
  type DefaultSchedulerCard,
  type DefaultSchedulerRevlog,
  type Grade,
} from "ts-fsrs";

export { Rating, State };
export type { Grade };

/** ts-fsrs card as stored in `cards.fsrs` (JSON: dates are ISO strings). */
export type StoredFsrsCard = Omit<DefaultSchedulerCard, "dueAt" | "lastReviewAt"> & {
  dueAt: string;
  lastReviewAt: string | null;
};
export type StoredRevlog = Omit<DefaultSchedulerRevlog, "dueAt" | "lastReviewAt" | "reviewTime"> & {
  dueAt: string;
  lastReviewAt: string | null;
  reviewTime: string;
};

export const GRADES: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];
export const DEFAULT_RETENTION = 0.9;

const DAY_MS = 86_400_000;

function toStored<T>(value: T) {
  return JSON.parse(JSON.stringify(value));
}

function fromStored(card: StoredFsrsCard): DefaultSchedulerCard {
  return {
    ...card,
    dueAt: new Date(card.dueAt),
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null,
  } as DefaultSchedulerCard;
}

export type ReviewOutcome = {
  card: StoredFsrsCard;
  revlog: StoredRevlog;
  due: Date;
  /** Days since the previous review (0 for a new card). */
  elapsedDays: number;
};

export type IntervalPreview = { grade: Grade; due: Date; label: string };

/** Thin wrapper around ts-fsrs so the rest of the app only deals with JSON cards. */
export class Scheduler {
  private constructor(private readonly fsrs: Awaited<ReturnType<typeof DefaultScheduler>>) {}

  /**
   * @param weights FSRS-7 parameters optimised from the learner's history (Settings);
   *   null/invalid → ts-fsrs defaults.
   */
  static async create(desiredRetention = DEFAULT_RETENTION, weights?: readonly number[] | null) {
    if (weights && weights.length > 0) {
      try {
        return new Scheduler(await DefaultScheduler({ desiredRetention, enableFuzz: true, weights }));
      } catch {
        // Fall through to defaults if the stored weights are rejected (e.g. after a model change).
      }
    }
    return new Scheduler(await DefaultScheduler({ desiredRetention, enableFuzz: true }));
  }

  newCard(now: Date): StoredFsrsCard {
    return toStored(this.fsrs.newCard({ now }));
  }

  review(card: StoredFsrsCard, grade: Grade, now: Date): ReviewOutcome {
    const result = this.fsrs.review({ card: fromStored(card), grade, now });
    const last = card.lastReviewAt ? new Date(card.lastReviewAt).getTime() : null;
    return {
      card: toStored(result.card),
      revlog: toStored(result.revlog),
      due: result.card.dueAt,
      elapsedDays: last === null ? 0 : Math.max(0, (now.getTime() - last) / DAY_MS),
    };
  }

  preview(card: StoredFsrsCard, now: Date): IntervalPreview[] {
    return [...this.fsrs.preview({ card: fromStored(card), now })].map((item) => ({
      grade: item.grade as Grade,
      due: item.card.dueAt,
      label: formatInterval(item.card.dueAt.getTime() - now.getTime()),
    }));
  }
}

/** Short Vietnamese interval label: "1 ph", "10 ph", "3 giờ", "4 ngày", "2 th", "1,5 năm". */
export function formatInterval(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} ph`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  const days = Math.round(ms / DAY_MS);
  if (days < 30) return `${days} ngày`;
  if (days < 365) return `${Math.round(days / 30)} th`;
  const years = Math.round((days / 365) * 10) / 10;
  return `${String(years).replace(".", ",")} năm`;
}
