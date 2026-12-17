import type { CardType, WordListStatus } from "@/lib/db/types";
import { knownCard, knownDuePair } from "./known";
import { State, type Scheduler, type StoredFsrsCard } from "./scheduler";

export const ACTIVE_STATUSES: WordListStatus[] = ["learning", "known"];

export function isActiveStatus(status: string | null | undefined) {
  return status === "learning" || status === "known";
}

type PlanWord = { id: string; status: WordListStatus };
type PlanCard = { id: string; word_id: string; card_type: CardType; suspended: boolean; fsrs: StoredFsrsCard; due: string };

export type CardWrite = { word_id: string; card_type: CardType; fsrs: StoredFsrsCard; due: string };

export type StatusPlan = {
  /** Words whose status changes, with the status they had (for undo). */
  words: { id: string; from: WordListStatus }[];
  /** Cards to create. */
  insert: CardWrite[];
  /** Still-new cards rewritten as "known" (previous state kept for undo). */
  replace: { id: string; fsrs: StoredFsrsCard; due: string; prev: { fsrs: StoredFsrsCard; due: string } }[];
  suspend: string[];
  unsuspend: string[];
};

/**
 * PLAN §10.4 — card changes for moving words to `target`:
 * - learning: un-suspend the word's cards; a word without a `recognize` card gets a new one (due now);
 * - known: un-suspend; a word never reviewed gets `recognize` + `recall` as if rated Easy,
 *   first due 14–28 days out (a word with real reviews keeps its cards as they are);
 * - catalog / ignored: suspend every card (history is kept).
 * Words already in `target` are left alone.
 */
export function planStatusChange(
  words: PlanWord[],
  cards: PlanCard[],
  target: WordListStatus,
  opts: { scheduler: Scheduler; now: Date; random?: () => number },
): StatusPlan {
  const plan: StatusPlan = { words: [], insert: [], replace: [], suspend: [], unsuspend: [] };
  const byWord = new Map<string, PlanCard[]>();
  for (const c of cards) byWord.set(c.word_id, [...(byWord.get(c.word_id) ?? []), c]);
  const { scheduler, now } = opts;

  for (const w of words) {
    if (w.status === target) continue;
    plan.words.push({ id: w.id, from: w.status });
    const wc = byWord.get(w.id) ?? [];

    if (target === "catalog" || target === "ignored") {
      plan.suspend.push(...wc.filter((c) => !c.suspended).map((c) => c.id));
      continue;
    }
    plan.unsuspend.push(...wc.filter((c) => c.suspended).map((c) => c.id));
    const recognize = wc.find((c) => c.card_type === "recognize");

    if (target === "learning") {
      if (!recognize) {
        const fsrs = scheduler.newCard(now);
        plan.insert.push({ word_id: w.id, card_type: "recognize", fsrs, due: fsrs.dueAt });
      }
      continue;
    }

    // known
    // Only the review cards count: practising a word in Luyện chữ (`write`) says nothing about its meaning.
    const reviewed = wc.some((c) => c.card_type !== "write" && (c.fsrs.state !== State.New || c.fsrs.reps > 0));
    if (reviewed) continue;
    const days = knownDuePair(opts.random);
    for (const [i, type] of (["recognize", "recall"] as const).entries()) {
      const fsrs = knownCard(scheduler, now, days[i]);
      const existing = wc.find((c) => c.card_type === type);
      if (existing) plan.replace.push({ id: existing.id, fsrs, due: fsrs.dueAt, prev: { fsrs: existing.fsrs, due: existing.due } });
      else plan.insert.push({ word_id: w.id, card_type: type, fsrs, due: fsrs.dueAt });
    }
  }
  return plan;
}
