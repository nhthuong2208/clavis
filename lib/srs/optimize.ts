/** Building FSRS training data from `review_logs` (pure; the optimizer runs on the server). */

const DAY = 86_400_000;

/** Fewer reviews than this give unreliable parameters (fsrs-rs / Anki suggest a few hundred+). */
export const MIN_TRAINING_REVIEWS = 400;

export type LogRow = { card_id: string; rating: number; reviewed_at: string; state: number | null };
export type TrainingReview = { rating: number; deltaT: number };

/**
 * Groups logs per card in time order and emits one item per review after the first
 * (each item = the card's history up to that review, as FSRS expects).
 * A log with pre-review state New (0) starts a fresh history — e.g. after "Học lại từ đầu".
 * `deltaT` is in (fractional) days; the first review of a history has deltaT 0.
 */
export function buildTrainingItems(logs: LogRow[]): TrainingReview[][] {
  const byCard = new Map<string, LogRow[]>();
  for (const l of logs) {
    if (l.rating < 1 || l.rating > 4) continue;
    byCard.set(l.card_id, [...(byCard.get(l.card_id) ?? []), l]);
  }
  const items: TrainingReview[][] = [];
  for (const cardLogs of byCard.values()) {
    cardLogs.sort((a, b) => new Date(a.reviewed_at).getTime() - new Date(b.reviewed_at).getTime());
    let history: TrainingReview[] = [];
    let prev = 0;
    for (const l of cardLogs) {
      const t = new Date(l.reviewed_at).getTime();
      if (history.length > 0 && l.state === 0) history = [];
      const deltaT = history.length === 0 ? 0 : Math.max(0, (t - prev) / DAY);
      history = [...history, { rating: l.rating, deltaT }];
      prev = t;
      if (history.length >= 2) items.push(history);
    }
  }
  return items;
}

/** Sanity check for optimizer output before saving (finite numbers, plausible length). */
export function validWeights(weights: unknown): weights is number[] {
  return Array.isArray(weights) && weights.length >= 17 && weights.length <= 64 && weights.every((w) => Number.isFinite(w));
}
