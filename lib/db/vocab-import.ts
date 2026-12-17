import type { SupabaseClient } from "@supabase/supabase-js";
import type { MergeExistingWord, MergePlan } from "@/lib/import/vocab-merge";
import { VOCAB_LAYOUT_KEY, parseVocabLayouts, type VocabLayouts } from "@/lib/import/vocab-layout";
import { chunk, fetchAllRows } from "./words";

/** PLAN §11.3: the `words` columns `planVocabMerge` needs. */
export function loadMergeExisting(sb: SupabaseClient, language = "zh") {
  return fetchAllRows<MergeExistingWord>((from, to) =>
    sb
      .from("words")
      .select("id, term, reading, meaning_vi, pos, extra, hsk_level")
      .eq("language", language)
      .order("id")
      .range(from, to),
  );
}

export type MergeProgress = { done: number; total: number };

/** Retries a request a few times: a long import can hit a dropped connection. */
async function withRetry<T extends { error: { message: string } | null }>(run: () => PromiseLike<T>, tries = 4) {
  let last: T | undefined;
  for (let i = 0; i < tries; i++) {
    last = await Promise.resolve(run()).catch((e: unknown) => ({ error: { message: String(e) } }) as T);
    if (!last.error) return last;
    await new Promise((r) => setTimeout(r, 500 * 2 ** i));
  }
  return last!;
}

/** Writes a merge plan: inserts (skipping terms added meanwhile), then the fill-in updates. */
export async function applyVocabMerge(
  sb: SupabaseClient,
  plan: MergePlan,
  onProgress?: (p: MergeProgress) => void,
) {
  const total = plan.inserts.length + plan.updates.length;
  let done = 0;
  let inserted = 0;
  for (const part of chunk(plan.inserts, 500)) {
    const { error, count } = await withRetry(() =>
      sb.from("words").upsert(part, { onConflict: "language,term", ignoreDuplicates: true, count: "exact" }),
    );
    if (error) throw new Error(`Thêm từ mới lỗi sau ${inserted} từ: ${error.message}`);
    inserted += count ?? part.length;
    done += part.length;
    onProgress?.({ done, total });
  }
  let updated = 0;
  for (const part of chunk(plan.updates, 10)) {
    const results = await Promise.all(part.map((u) => withRetry(() => sb.from("words").update(u.patch).eq("id", u.id))));
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(`Cập nhật từ lỗi sau ${updated} từ: ${failed.error.message}`);
    updated += part.length;
    done += part.length;
    onProgress?.({ done, total });
  }
  return { inserted, updated };
}

export async function loadVocabLayouts(sb: SupabaseClient) {
  const { data, error } = await sb.from("settings").select("value").eq("key", VOCAB_LAYOUT_KEY).maybeSingle();
  if (error) throw error;
  return parseVocabLayouts(data?.value);
}

export async function saveVocabLayouts(sb: SupabaseClient, layouts: VocabLayouts) {
  const { error } = await sb.from("settings").upsert({ key: VOCAB_LAYOUT_KEY, value: layouts });
  if (error) throw error;
}
