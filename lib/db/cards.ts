import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfNextStudyDay } from "@/lib/srs/day";
import { qualifyingContextTypes, type ContextCardType } from "@/lib/srs/context-cards";
import type { Scheduler } from "@/lib/srs/scheduler";
import { chunk, fetchContexts, IN_CHUNK } from "./words";

/**
 * Unlocks `cloze` / `chunk` cards (PLAN §4.2) for words whose `recall` card has been
 * reviewed at least once and that have a qualifying context. New cards are due the next
 * study day so they never land on the same day as a sibling. Returns the created card ids.
 */
export async function unlockContextCards(
  sb: SupabaseClient,
  scheduler: Scheduler,
  wordIds: string[],
  enabled: ContextCardType[],
  now = new Date(),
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
    for (const row of (data ?? []) as unknown as { word_id: string; fsrs: { reps?: number }; words: { term: string } | null }[]) {
      if ((row.fsrs?.reps ?? 0) >= 1 && row.words) ready.push({ id: row.word_id, term: row.words.term });
    }
  }
  if (ready.length === 0) return [];

  const contexts = await fetchContexts(sb, ready.map((w) => w.id));
  const due = startOfNextStudyDay(now);
  const fsrs = scheduler.newCard(due);
  const rows = ready.flatMap((w) =>
    qualifyingContextTypes(w.term, contexts.filter((c) => c.word_id === w.id))
      .filter((t) => enabled.includes(t))
      .map((card_type) => ({ word_id: w.id, card_type, fsrs, due: due.toISOString() })),
  );
  if (rows.length === 0) return [];

  const { data, error } = await sb
    .from("cards")
    .upsert(rows, { onConflict: "word_id,card_type", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return (data ?? []).map((r) => r.id as string);
}
