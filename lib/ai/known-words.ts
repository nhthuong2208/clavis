import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_KNOWN_WORDS } from "@/lib/ai/prompts/enrich";

/** Up to MAX_KNOWN_WORDS terms the learner has already reviewed, shuffled. */
export async function loadKnownWords(sb: SupabaseClient, exclude: Set<string> = new Set(), limit = MAX_KNOWN_WORDS) {
  const { data, error } = await sb
    .from("cards")
    .select("words(term)")
    .eq("card_type", "recognize")
    .neq("fsrs->>state", 0)
    .limit(1000);
  if (error) throw error;
  const terms = [
    ...new Set(
      ((data ?? []) as unknown as { words: { term: string } | null }[])
        .map((r) => r.words?.term)
        .filter((t): t is string => !!t && !exclude.has(t)),
    ),
  ];
  for (let i = terms.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [terms[i], terms[j]] = [terms[j], terms[i]];
  }
  return terms.slice(0, limit);
}

