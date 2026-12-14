import type { SupabaseClient } from "@supabase/supabase-js";
import { loadReviewSession, saveReview, type ReviewItem, type ReviewSessionData } from "@/lib/db/review";
import type { WordContext } from "@/lib/db/types";
import type { StudySettings } from "@/lib/settings";
import { Scheduler, type Grade, type ReviewOutcome } from "@/lib/srs/scheduler";
import { idbGet, idbSet } from "./idb";

const SNAPSHOT_KEY = "review-snapshot";
const OUTBOX_KEY = "review-outbox";

/** Last review session loaded online, so the review page works offline (PLAN Phase 6). */
export type ReviewSnapshot = {
  savedAt: string;
  settings: StudySettings;
  queue: ReviewItem[];
  contexts: [string, WordContext[]][];
  reviewsDoneToday: number;
};

/** A review made offline, replayed with saveReview() when back online. */
export type PendingReview = {
  id: string;
  item: ReviewItem;
  grade: Grade;
  outcome: Omit<ReviewOutcome, "due"> & { due: string };
  durationMs: number;
  now: string;
  settings: StudySettings;
};

export async function saveSnapshot(settings: StudySettings, data: ReviewSessionData) {
  const snapshot: ReviewSnapshot = {
    savedAt: new Date().toISOString(),
    settings,
    queue: data.queue,
    contexts: [...data.contexts.entries()],
    reviewsDoneToday: data.reviewsDoneToday,
  };
  await idbSet(SNAPSHOT_KEY, snapshot);
}

/** The cached session minus cards already reviewed offline. */
export async function loadSnapshot(): Promise<(ReviewSessionData & { settings: StudySettings; savedAt: string }) | null> {
  const snap = await idbGet<ReviewSnapshot>(SNAPSHOT_KEY);
  if (!snap) return null;
  const pending = await getOutbox();
  const done = new Set(pending.map((p) => p.item.id));
  return {
    settings: snap.settings,
    savedAt: snap.savedAt,
    queue: snap.queue.filter((q) => !done.has(q.id)),
    contexts: new Map(snap.contexts),
    reviewsDoneToday: snap.reviewsDoneToday + pending.length,
    newDoneToday: 0,
    promotedIds: [],
    roadmapPending: 0,
  };
}

export async function getOutbox(): Promise<PendingReview[]> {
  return (await idbGet<PendingReview[]>(OUTBOX_KEY)) ?? [];
}

export async function enqueueReview(review: PendingReview) {
  await idbSet(OUTBOX_KEY, [...(await getOutbox()), review]);
}

/** Undo of a review that never reached the server. */
export async function removeQueuedReview(id: string) {
  await idbSet(OUTBOX_KEY, (await getOutbox()).filter((r) => r.id !== id));
}

/** True for errors that mean "no network" rather than a server-side rejection. */
export function isNetworkError(e: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);
}

let flushing: Promise<number> | null = null;

/** Replays offline reviews in order; stops at the first network failure. Returns how many were saved. */
export function flushOutbox(sb: SupabaseClient): Promise<number> {
  flushing ??= (async () => {
    let saved = 0;
    try {
      for (const r of await getOutbox()) {
        const scheduler = await Scheduler.create(r.settings.retention, r.settings.fsrsWeights);
        try {
          await saveReview(sb, scheduler, {
            item: r.item,
            grade: r.grade,
            outcome: { ...r.outcome, due: new Date(r.outcome.due) },
            durationMs: r.durationMs,
            now: new Date(r.now),
            settings: r.settings,
          });
          saved++;
        } catch (e) {
          if (isNetworkError(e)) break;
          console.error("Dropping offline review that the server rejected", e);
        }
        await removeQueuedReview(r.id);
      }
    } finally {
      flushing = null;
    }
    return saved;
  })();
  return flushing;
}

/** Refreshes the offline snapshot (called while online, at most every `maxAgeMs`). */
export async function refreshSnapshot(sb: SupabaseClient, settings: StudySettings, maxAgeMs = 30 * 60_000) {
  const snap = await idbGet<ReviewSnapshot>(SNAPSHOT_KEY);
  if (snap && Date.now() - new Date(snap.savedAt).getTime() < maxAgeMs) return;
  await saveSnapshot(settings, await loadReviewSession(sb, settings));
}

/** Drops a card reviewed online from the snapshot, so an offline reload doesn't show it again. */
export async function markSnapshotReviewed(cardId: string) {
  const snap = await idbGet<ReviewSnapshot>(SNAPSHOT_KEY);
  if (!snap || !snap.queue.some((q) => q.id === cardId)) return;
  await idbSet(SNAPSHOT_KEY, { ...snap, queue: snap.queue.filter((q) => q.id !== cardId), reviewsDoneToday: snap.reviewsDoneToday + 1 });
}
