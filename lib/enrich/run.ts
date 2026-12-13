import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ENRICH_BATCH_SIZE, MAX_KNOWN_WORDS, enrichOutputSchema, enrichSystemPrompt, enrichUserPrompt } from "@/lib/ai/prompts/enrich";
import { runAI } from "@/lib/ai/router";
import { unlockContextCards } from "@/lib/db/cards";
import type { Word, WordContext } from "@/lib/db/types";
import { enabledContextCardTypes, loadStudySettings } from "@/lib/settings";
import { Scheduler } from "@/lib/srs/scheduler";
import { buildEnrichUpdates } from "./apply";

/** Up to MAX_KNOWN_WORDS terms the learner has already reviewed, shuffled. */
async function loadKnownWords(sb: SupabaseClient, exclude: Set<string>) {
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
  return terms.slice(0, MAX_KNOWN_WORDS);
}

/**
 * Enriches one batch of words with the `enrich` task and saves the result:
 * word fields, AI contexts (replacing earlier AI ones; user contexts are kept),
 * then unlocks cloze/chunk cards where the word is ready for them.
 */
export async function enrichWords(sb: SupabaseClient, wordIds: string[]) {
  const ids = [...new Set(wordIds)].slice(0, ENRICH_BATCH_SIZE);
  const { data: rows, error } = await sb.from("words").select("*").in("id", ids);
  if (error) throw error;
  const words = (rows ?? []) as Word[];
  if (words.length === 0) return { enriched: [] as string[], missing: ids, model: null };

  const settings = await loadStudySettings(sb);
  const knownWords = await loadKnownWords(sb, new Set(words.map((w) => w.term)));
  const { data, route } = await runAI(sb, {
    task: "enrich",
    system: enrichSystemPrompt(settings.level),
    user: enrichUserPrompt(
      words.map((w) => ({ term: w.term, meaning_hint: w.meaning_vi })),
      knownWords,
    ),
    schema: enrichOutputSchema,
    maxTokens: 16000,
  });

  const { data: existing, error: ctxError } = await sb
    .from("contexts")
    .select("word_id, text, source")
    .in("word_id", words.map((w) => w.id));
  if (ctxError) throw ctxError;
  const userContexts = ((existing ?? []) as Pick<WordContext, "word_id" | "text" | "source">[]).filter(
    (c) => c.source !== "ai",
  );

  const { updates, contexts, missing } = buildEnrichUpdates(words, data.items, userContexts);
  const enriched = updates.map((u) => u.id);

  await Promise.all(
    updates.map(async ({ id, patch }) => {
      const { error: e } = await sb.from("words").update(patch).eq("id", id);
      if (e) throw e;
    }),
  );
  if (enriched.length > 0) {
    const { error: delError } = await sb.from("contexts").delete().eq("source", "ai").in("word_id", enriched);
    if (delError) throw delError;
  }
  if (contexts.length > 0) {
    const { error: insError } = await sb.from("contexts").insert(contexts);
    if (insError) throw insError;
  }

  const scheduler = await Scheduler.create(settings.retention);
  await unlockContextCards(sb, scheduler, enriched, enabledContextCardTypes(settings));

  return { enriched, missing, model: `${route.provider}/${route.model}` };
}
