import { State } from "./scheduler";

export type WordStatus = "new" | "learning" | "remembering" | "mastered";

export const WORD_STATUS_LABEL: Record<WordStatus, string> = {
  new: "Mới",
  learning: "Đang học",
  remembering: "Đang nhớ",
  mastered: "Đã thuộc",
};

type CardLike = { card_type: string; fsrs: { state: number; stability: number } };

/**
 * PLAN §4.2: Mới → Đang học (S < 7 days) → Đang nhớ (S < 21) → Đã thuộc
 * (S ≥ 21 for both `recognize` and `recall`). Uses the weaker of the two core cards;
 * a missing `recall` card counts as S = 0.
 */
export function wordStatus(cards: CardLike[]): WordStatus {
  const recognize = cards.find((c) => c.card_type === "recognize");
  if (!recognize || recognize.fsrs.state === State.New) return "new";
  const recall = cards.find((c) => c.card_type === "recall");
  const recallStability = recall && recall.fsrs.state !== State.New ? recall.fsrs.stability : 0;
  const s = Math.min(recognize.fsrs.stability, recallStability);
  if (s >= 21) return "mastered";
  if (s >= 7) return "remembering";
  return "learning";
}
