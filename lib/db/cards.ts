import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfNextStudyDay } from "@/lib/srs/day";
import { qualifyingContextTypes, type ContextCardType } from "@/lib/srs/context-cards";
import { isSeededCard } from "@/lib/srs/known";
import type { Scheduler } from "@/lib/srs/scheduler";
import { chunk, fetchAllRows, fetchContexts, IN_CHUNK } from "./words";

/**
 * Unlocks `cloze` / `chunk` / `listen` cards (PLAN §4.2) for words whose `recall` card has
 * been reviewed at least once (cloze/chunk also need a qualifying context). A `recall` card
 * created by marking the word "known" (PLAN §10.4) only counts after its first real review. New cards are
 * due from the next study day so they never land on the same day as a sibling; with
 * `spreadDays` > 1 they are spread over that many days (used when back-filling).
 * Returns the created card ids.
 */
export async function unlockContextCards(
  sb: SupabaseClient,
  scheduler: Scheduler,
  wordIds: string[],
  enabled: ContextCardType[],
  now = new Date(),
  spreadDays = 1,
): Promise<string[]> {
  if (wordIds.length === 0 || enabled.length === 0) return [];

  const ready: { id: string; term: string }[] = [];
  for (const part of chunk([...new Set(wordIds)], IN_CHUNK)) {
    const { data, error } = await sb
      .from("cards")
      .select("word_id, fsrs, words(term)")
      .eq("card_type", "recall")
      .in("word_id", part);
    if (error) throw error;
    for (const row of (data ?? []) as unknown as { word_id: string; fsrs: { reps?: number; seeded?: unknown }; words: { term: string } | null }[]) {
      if ((row.fsrs?.reps ?? 0) >= 1 && !isSeededCard(row.fsrs) && row.words) {
        ready.push({ id: row.word_id, term: row.words.term });
      }
    }
  }
  if (ready.length === 0) return [];

  const contexts = await fetchContexts(sb, ready.map((w) => w.id));
  const first = startOfNextStudyDay(now);
  const rows = ready.flatMap((w, i) => {
    const due = new Date(first);
    due.setDate(due.getDate() + (i % Math.max(1, spreadDays)));
    const fsrs = scheduler.newCard(due);
    return qualifyingContextTypes(w.term, contexts.filter((c) => c.word_id === w.id))
      .filter((t) => enabled.includes(t))
      .map((card_type) => ({ word_id: w.id, card_type, fsrs, due: due.toISOString() }));
  });
  if (rows.length === 0) return [];

  const created: string[] = [];
  for (const part of chunk(rows, IN_CHUNK)) {
    const { data, error } = await sb
      .from("cards")
      .upsert(part, { onConflict: "word_id,card_type", ignoreDuplicates: true })
      .select("id");
    if (error) throw error;
    created.push(...(data ?? []).map((r) => r.id as string));
  }
  return created;
}

/**
 * After a card type is switched on in Settings: unlock it for every word whose `recall`
 * card was already reviewed, spread over a week so the queue isn't flooded.
 */
export async function backfillContextCards(
  sb: SupabaseClient,
  scheduler: Scheduler,
  types: ContextCardType[],
  now = new Date(),
) {
  if (types.length === 0) return 0;
  const recall = await fetchAllRows<{ word_id: string }>((from, to) =>
    sb.from("cards").select("word_id").eq("card_type", "recall").neq("fsrs->>reps", 0).order("id").range(from, to),
  );
  const ids = await unlockContextCards(sb, scheduler, recall.map((r) => r.word_id), types, now, 7);
  return ids.length;
}
