import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudySettings } from "@/lib/settings";
import { startOfNextStudyDay, startOfStudyDay } from "@/lib/srs/day";
import { buildQueue } from "@/lib/srs/queue";
import { State, type Grade, type ReviewOutcome, type Scheduler, type StoredFsrsCard } from "@/lib/srs/scheduler";
import type { Card, CardType, ReviewLogInsert, Word, WordContext } from "./types";
import { fetchAllRows, fetchContexts } from "./words";

/** Card types reviewable so far (cloze/chunk from Phase 3, listen in Phase 6). */
export const ENABLED_CARD_TYPES: CardType[] = ["recognize", "recall"];

export type ReviewItem = Card & { words: Word };

export type ReviewSessionData = {
  queue: ReviewItem[];
  contexts: Map<string, WordContext[]>;
  reviewsDoneToday: number;
  newDoneToday: number;
};

type TodayLog = { state: number | null; cards: { word_id: string; card_type: CardType } | null };

export async function loadReviewSession(
  sb: SupabaseClient,
  settings: StudySettings,
  now = new Date(),
  { withContexts = true } = {},
): Promise<ReviewSessionData> {
  const dayStart = startOfStudyDay(now).toISOString();

  const todayLogs = await fetchAllRows<TodayLog>((from, to) =>
    sb
      .from("review_logs")
      .select("state, cards(word_id, card_type)")
      .gte("reviewed_at", dayStart)
      .order("id")
      .range(from, to),
  );
  const reviewsDoneToday = todayLogs.length;
  const newDoneToday = todayLogs.filter(
    (l) => l.state === State.New && l.cards?.card_type === "recognize",
  ).length;
  const reviewedTodayWordIds = new Set(
    todayLogs.map((l) => l.cards?.word_id).filter((id): id is string => !!id),
  );

  const reviewLimit = Math.max(0, settings.maxReviewsPerDay - reviewsDoneToday);
  const newLimit = Math.max(0, settings.newPerDay - newDoneToday);

  // Due = already-studied cards, plus unlocked non-recognize cards that are still new.
  const { data: due, error: dueError } = await sb
    .from("cards")
    .select("*, words(*)")
    .eq("suspended", false)
    .in("card_type", ENABLED_CARD_TYPES)
    .lte("due", now.toISOString())
    .or("fsrs->>state.neq.0,card_type.neq.recognize")
    .order("due")
    .limit(Math.min(2000, reviewLimit + 500));
  if (dueError) throw dueError;

  const { data: fresh, error: freshError } = await sb
    .from("cards")
    .select("*, words(*)")
    .eq("suspended", false)
    .eq("card_type", "recognize")
    .eq("fsrs->>state", State.New)
    .order("due")
    .limit(newLimit + 100);
  if (freshError) throw freshError;

  const queue = buildQueue<ReviewItem>({
    due: (due ?? []) as ReviewItem[],
    fresh: newLimit > 0 ? ((fresh ?? []) as ReviewItem[]) : [],
    reviewedTodayWordIds,
    newLimit,
    reviewLimit,
  });

  const contexts = new Map<string, WordContext[]>();
  const wordIds = withContexts ? [...new Set(queue.map((q) => q.word_id))] : [];
  for (const ctx of await fetchContexts(sb, wordIds)) {
    contexts.set(ctx.word_id, [...(contexts.get(ctx.word_id) ?? []), ctx]);
  }

  return { queue, contexts, reviewsDoneToday, newDoneToday };
}

export type SavedReview = {
  logId: number;
  /** `recall` card created because this was the word's first `recognize` review. */
  unlockedCardId: string | null;
};

export async function saveReview(
  sb: SupabaseClient,
  scheduler: Scheduler,
  args: { item: ReviewItem; grade: Grade; outcome: ReviewOutcome; durationMs: number; now: Date },
): Promise<SavedReview> {
  const { item, grade, outcome, durationMs, now } = args;

  const { error: cardError } = await sb
    .from("cards")
    .update({ fsrs: outcome.card, due: outcome.due.toISOString() })
    .eq("id", item.id);
  if (cardError) throw cardError;

  const log: ReviewLogInsert = {
    card_id: item.id,
    rating: grade,
    reviewed_at: now.toISOString(),
    elapsed_days: outcome.elapsedDays,
    scheduled_days: outcome.card.scheduledDays,
    duration_ms: Math.round(durationMs),
    state: item.fsrs.state,
    revlog: outcome.revlog,
  };
  const { data: logRow, error: logError } = await sb.from("review_logs").insert(log).select("id").single();
  if (logError) throw logError;

  let unlockedCardId: string | null = null;
  if (item.card_type === "recognize" && item.fsrs.reps === 0) {
    // Unlock `recall`, due tomorrow so siblings are never reviewed the same day.
    const tomorrow = startOfNextStudyDay(now);
    const fsrs = scheduler.newCard(tomorrow);
    const { data, error } = await sb
      .from("cards")
      .upsert(
        { word_id: item.word_id, card_type: "recall", fsrs, due: tomorrow.toISOString() },
        { onConflict: "word_id,card_type", ignoreDuplicates: true },
      )
      .select("id");
    if (error) throw error;
    unlockedCardId = data?.[0]?.id ?? null;
  }

  return { logId: logRow.id, unlockedCardId };
}

/** Undo: restore the card, delete the log and any card the review unlocked. */
export async function revertReview(
  sb: SupabaseClient,
  args: { cardId: string; prevFsrs: StoredFsrsCard; prevDue: string; saved: SavedReview },
) {
  const { cardId, prevFsrs, prevDue, saved } = args;
  if (saved.unlockedCardId) {
    const { error } = await sb.from("cards").delete().eq("id", saved.unlockedCardId);
    if (error) throw error;
  }
  const { error: logError } = await sb.from("review_logs").delete().eq("id", saved.logId);
  if (logError) throw logError;
  const { error } = await sb.from("cards").update({ fsrs: prevFsrs, due: prevDue }).eq("id", cardId);
  if (error) throw error;
}

/** Counts for the Today page. */
export async function loadTodayCounts(sb: SupabaseClient, settings: StudySettings, now = new Date()) {
  const session = await loadReviewSession(sb, settings, now, { withContexts: false });
  const fresh = session.queue.filter((q) => q.card_type === "recognize" && q.fsrs.state === State.New);
  const { count: totalWords } = await sb.from("words").select("id", { count: "exact", head: true });
  return {
    due: session.queue.length - fresh.length,
    fresh: fresh.length,
    reviewsDoneToday: session.reviewsDoneToday,
    totalWords: totalWords ?? 0,
  };
}
