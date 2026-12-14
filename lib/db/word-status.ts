import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scheduler, StoredFsrsCard } from "@/lib/srs/scheduler";
import { planStatusChange } from "@/lib/srs/status-change";
import type { Card, WordListStatus } from "./types";
import { chunk, IN_CHUNK } from "./words";

export const LIST_STATUS_LABEL: Record<WordListStatus, string> = {
  catalog: "Chưa học",
  learning: "Đang học",
  known: "Đã biết",
  ignored: "Bỏ qua",
};

/** Everything needed to undo a status change. */
export type StatusUndo = {
  words: { id: string; from: WordListStatus }[];
  insertedCardIds: string[];
  replaced: { id: string; fsrs: StoredFsrsCard; due: string }[];
  suspended: string[];
  unsuspended: string[];
};

export type StatusChangeResult = {
  changed: number;
  undo: StatusUndo;
  /** Changed words now learning/known that AI hasn't enriched yet (PLAN §10.7). */
  needEnrich: string[];
};

async function updateIn(sb: SupabaseClient, table: string, patch: Record<string, unknown>, ids: string[]) {
  for (const part of chunk(ids, IN_CHUNK)) {
    const { error } = await sb.from(table).update(patch).in("id", part);
    if (error) throw error;
  }
}

/**
 * PLAN §10.4 — moves words to `target`, creating / suspending / un-suspending their cards
 * (see planStatusChange). Returns an undo record for undoStatusChange.
 */
export async function changeWordStatus(
  sb: SupabaseClient,
  scheduler: Scheduler,
  wordIds: string[],
  target: WordListStatus,
  now = new Date(),
): Promise<StatusChangeResult> {
  const ids = [...new Set(wordIds)];
  const words: { id: string; status: WordListStatus; enriched: boolean }[] = [];
  const cards: Card[] = [];
  for (const part of chunk(ids, IN_CHUNK)) {
    const [w, c] = await Promise.all([
      sb.from("words").select("id, status, enriched").in("id", part),
      sb.from("cards").select("*").in("word_id", part),
    ]);
    if (w.error) throw w.error;
    if (c.error) throw c.error;
    words.push(...(w.data ?? []));
    cards.push(...((c.data ?? []) as Card[]));
  }

  const plan = planStatusChange(words, cards, target, { scheduler, now });
  const undo: StatusUndo = {
    words: plan.words,
    insertedCardIds: [],
    replaced: plan.replace.map((r) => ({ id: r.id, ...r.prev })),
    suspended: plan.suspend,
    unsuspended: plan.unsuspend,
  };

  // Status first: if a later step fails, the word is at least visible where the user expects it.
  await updateIn(sb, "words", { status: target }, plan.words.map((w) => w.id));
  await updateIn(sb, "cards", { suspended: true }, plan.suspend);
  await updateIn(sb, "cards", { suspended: false }, plan.unsuspend);
  for (const r of plan.replace) {
    const { error } = await sb.from("cards").update({ fsrs: r.fsrs, due: r.due }).eq("id", r.id);
    if (error) throw error;
  }
  for (const part of chunk(plan.insert, IN_CHUNK)) {
    const { data, error } = await sb
      .from("cards")
      .upsert(part, { onConflict: "word_id,card_type", ignoreDuplicates: true })
      .select("id");
    if (error) throw error;
    undo.insertedCardIds.push(...(data ?? []).map((r) => r.id as string));
  }

  const changedIds = new Set(plan.words.map((w) => w.id));
  const needEnrich =
    target === "learning" || target === "known"
      ? words.filter((w) => changedIds.has(w.id) && !w.enriched).map((w) => w.id)
      : [];
  return { changed: plan.words.length, undo, needEnrich };
}

/** Reverts changeWordStatus. Review history is never touched by either. */
export async function undoStatusChange(sb: SupabaseClient, undo: StatusUndo) {
  for (const part of chunk(undo.insertedCardIds, IN_CHUNK)) {
    const { error } = await sb.from("cards").delete().in("id", part);
    if (error) throw error;
  }
  for (const r of undo.replaced) {
    const { error } = await sb.from("cards").update({ fsrs: r.fsrs, due: r.due }).eq("id", r.id);
    if (error) throw error;
  }
  await updateIn(sb, "cards", { suspended: false }, undo.suspended);
  await updateIn(sb, "cards", { suspended: true }, undo.unsuspended);
  const byStatus = new Map<WordListStatus, string[]>();
  for (const w of undo.words) byStatus.set(w.from, [...(byStatus.get(w.from) ?? []), w.id]);
  for (const [status, ids] of byStatus) await updateIn(sb, "words", { status }, ids);
}
