import type { SupabaseClient } from "@supabase/supabase-js";
import { enabledCardTypes, enabledContextCardTypes, type StudySettings } from "@/lib/settings";
import { clozeExamples, usableChunks } from "@/lib/srs/context-cards";
import { startOfNextStudyDay, startOfStudyDay } from "@/lib/srs/day";
import { buildQueue } from "@/lib/srs/queue";
import { isSeededCard } from "@/lib/srs/known";
import { State, type Grade, type ReviewOutcome, type Scheduler, type StoredFsrsCard } from "@/lib/srs/scheduler";
import { ACTIVE_STATUSES } from "@/lib/srs/status-change";
import type { Card, CardType, ReviewLogInsert, Word, WordContext } from "./types";
import { unlockContextCards } from "./cards";
import { pickRoadmapWords } from "./hsk";
import { changeWordStatus } from "./word-status";
import { fetchAllRows, fetchContexts } from "./words";

/** Card types that have a review UI. Settings narrow this further. */
export const ENABLED_CARD_TYPES: CardType[] = ["recognize", "recall", "cloze", "chunk", "listen"];

export type ReviewItem = Card & { words: Word };

export type ReviewSessionData = {
  queue: ReviewItem[];
  contexts: Map<string, WordContext[]>;
  reviewsDoneToday: number;
  newDoneToday: number;
  /** HSK roadmap words moved catalog → learning for this session (PLAN §10.6). */
  promotedIds: string[];
  /** Roadmap words that would be picked (when not promoting, e.g. for the Today counts). */
  roadmapPending: number;
};

type TodayLog = { state: number | null; cards: { word_id: string; card_type: CardType } | null };

export async function loadReviewSession(
  sb: SupabaseClient,
  settings: StudySettings,
  now = new Date(),
  {
    withContexts = true,
    promoteWith,
  }: {
    withContexts?: boolean;
    /** Pass the scheduler to actually pull today's HSK roadmap words into the library. */
    promoteWith?: Scheduler;
  } = {},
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
  // Luyện chữ (`write`, PLAN §11.5) has its own limits; its reviews only bury the word for today.
  const reviewsDoneToday = todayLogs.filter((l) => l.cards?.card_type !== "write").length;
  const newDoneToday = todayLogs.filter(
    (l) => l.state === State.New && l.cards?.card_type === "recognize",
  ).length;
  const reviewedTodayWordIds = new Set(
    todayLogs.map((l) => l.cards?.word_id).filter((id): id is string => !!id),
  );

  const reviewLimit = Math.max(0, settings.maxReviewsPerDay - reviewsDoneToday);
  const newLimit = Math.max(0, settings.newPerDay - newDoneToday);

  const cardTypes = enabledCardTypes(settings).filter((t) => ENABLED_CARD_TYPES.includes(t));

  // Due = already-studied cards, plus unlocked non-recognize cards that are still new.
  // Words that are `catalog` / `ignored` never reach the queue (PLAN §10.4).
  const { data: due, error: dueError } = await sb
    .from("cards")
    .select("*, words!inner(*)")
    .in("words.status", ACTIVE_STATUSES)
    .eq("suspended", false)
    .in("card_type", cardTypes)
    .lte("due", now.toISOString())
    .or("fsrs->>state.neq.0,card_type.neq.recognize")
    .order("due")
    .limit(Math.min(2000, reviewLimit + 500));
  if (dueError) throw dueError;

  const hskOnly = settings.newWordSource === "hsk";
  let freshQuery = sb
    .from("cards")
    .select("*, words!inner(*)")
    .in("words.status", ACTIVE_STATUSES)
    .eq("suspended", false)
    .eq("card_type", "recognize")
    .eq("fsrs->>state", State.New);
  if (hskOnly) freshQuery = freshQuery.not("words.hsk_level", "is", null);
  const { data: fresh, error: freshError } = await freshQuery.order("due").limit(newLimit + 100);
  if (freshError) throw freshError;
  const freshItems = (fresh ?? []) as ReviewItem[];
  if (hskOnly) freshItems.sort((a, b) => (a.words.hsk_order ?? Infinity) - (b.words.hsk_order ?? Infinity));

  // PLAN §10.6: not enough new words of our own → take the next ones from the HSK roadmap.
  let promotedIds: string[] = [];
  let roadmapPending = 0;
  const available = freshItems.filter((f) => !reviewedTodayWordIds.has(f.word_id)).length;
  if (settings.newWordSource !== "imported" && newLimit > available) {
    const picked = await pickRoadmapWords(sb, settings.hskLevel, newLimit - available);
    if (picked.length > 0 && promoteWith) {
      await changeWordStatus(sb, promoteWith, picked, "learning", now);
      const { data: added, error: addedError } = await sb
        .from("cards")
        .select("*, words!inner(*)")
        .eq("card_type", "recognize")
        .in("word_id", picked);
      if (addedError) throw addedError;
      const rank = new Map(picked.map((id, i) => [id, i]));
      freshItems.push(...((added ?? []) as ReviewItem[]).sort((a, b) => rank.get(a.word_id)! - rank.get(b.word_id)!));
      promotedIds = picked;
    } else {
      roadmapPending = picked.length;
    }
  }

  // cloze/chunk cards need a usable context; skip them if it was deleted since.
  const contexts = new Map<string, WordContext[]>();
  const addContexts = (rows: WordContext[]) => {
    for (const ctx of rows) contexts.set(ctx.word_id, [...(contexts.get(ctx.word_id) ?? []), ctx]);
  };
  const dueItems = (due ?? []) as ReviewItem[];
  const contextWordIds = [
    ...new Set(dueItems.filter((c) => c.card_type === "cloze" || c.card_type === "chunk").map((c) => c.word_id)),
  ];
  addContexts(await fetchContexts(sb, contextWordIds));
  const usableDue = dueItems.filter((c) => {
    const ctx = contexts.get(c.word_id) ?? [];
    if (c.card_type === "cloze") return clozeExamples(c.words.term, ctx).length > 0;
    if (c.card_type === "chunk") return usableChunks(ctx).length > 0;
    return true;
  });

  const queue = buildQueue<ReviewItem>({
    due: usableDue,
    fresh: newLimit > 0 ? freshItems : [],
    reviewedTodayWordIds,
    newLimit,
    reviewLimit,
  });

  const loaded = new Set(contextWordIds);
  const wordIds = withContexts ? [...new Set(queue.map((q) => q.word_id))].filter((id) => !loaded.has(id)) : [];
  addContexts(await fetchContexts(sb, wordIds));

  return { queue, contexts, reviewsDoneToday, newDoneToday, promotedIds, roadmapPending };
}

export type SavedReview = {
  logId: number;
  /**
   * Cards created by this review: `recall` after the first `recognize` review,
   * `cloze`/`chunk` after the first `recall` review. Deleted again on undo.
   */
  unlockedCardIds: string[];
};

export async function saveReview(
  sb: SupabaseClient,
  scheduler: Scheduler,
  args: {
    item: ReviewItem;
    grade: Grade;
    outcome: ReviewOutcome;
    durationMs: number;
    now: Date;
    settings: StudySettings;
  },
): Promise<SavedReview> {
  const { item, grade, outcome, durationMs, now, settings } = args;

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

  const unlockedCardIds: string[] = [];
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
    if (data?.[0]?.id) unlockedCardIds.push(data[0].id);
  }
  if (item.card_type === "recall" && (item.fsrs.reps === 0 || isSeededCard(item.fsrs))) {
    // The card row is already updated (reps ≥ 1, no seeded flag), so cloze/chunk can unlock now.
    // A seeded card comes from marking the word "known" (PLAN §10.4): its first real review counts.
    unlockedCardIds.push(
      ...(await unlockContextCards(sb, scheduler, [item.word_id], enabledContextCardTypes(settings), now)),
    );
  }

  return { logId: logRow.id, unlockedCardIds };
}

/** Undo: restore the card, delete the log and any card the review unlocked. */
export async function revertReview(
  sb: SupabaseClient,
  args: { cardId: string; prevFsrs: StoredFsrsCard; prevDue: string; saved: SavedReview },
) {
  const { cardId, prevFsrs, prevDue, saved } = args;
  if (saved.unlockedCardIds.length > 0) {
    const { error } = await sb.from("cards").delete().in("id", saved.unlockedCardIds);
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
  const { count: totalWords } = await sb
    .from("words")
    .select("id", { count: "exact", head: true })
    .in("status", ACTIVE_STATUSES);
  return {
    due: session.queue.length - fresh.length,
    fresh: fresh.length + session.roadmapPending,
    reviewsDoneToday: session.reviewsDoneToday,
    totalWords: totalWords ?? 0,
  };
}
