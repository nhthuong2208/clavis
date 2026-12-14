import type { SupabaseClient } from "@supabase/supabase-js";
import { pickDrillTargets, shuffle, type DrillSource } from "@/lib/context/drill";
import { ACTIVE_STATUSES } from "@/lib/srs/status-change";
import { fetchContexts } from "./words";

const DAY = 86_400_000;
/** Candidates loaded with their chunks before picking. */
const POOL = 40;

async function candidateWordIds(sb: SupabaseClient, source: DrillSource, tag?: string): Promise<string[]> {
  const now = Date.now();
  if (source === "recent") {
    const { data, error } = await sb
      .from("review_logs")
      .select("cards(word_id)")
      .gte("reviewed_at", new Date(now - 3 * DAY).toISOString())
      .order("id", { ascending: false })
      .limit(1000);
    if (error) throw error;
    return ((data ?? []) as unknown as { cards: { word_id: string } | null }[])
      .map((r) => r.cards?.word_id)
      .filter((id): id is string => !!id);
  }
  if (source === "due") {
    const { data, error } = await sb
      .from("cards")
      .select("word_id")
      .eq("suspended", false)
      .neq("fsrs->>state", 0)
      .lte("due", new Date(now + 3 * DAY).toISOString())
      .order("due")
      .limit(300);
    if (error) throw error;
    return (data ?? []).map((r) => r.word_id as string);
  }
  let query = sb.from("words").select("id").in("status", ACTIVE_STATUSES).limit(3000);
  if (source === "tag" && tag) query = query.contains("tags", [tag]);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((r) => r.id as string);
}

/** Chooses the words for one drill from the selected source. */
export async function loadDrillTargets(sb: SupabaseClient, source: DrillSource, count: number, tag?: string) {
  const ids = shuffle([...new Set(await candidateWordIds(sb, source, tag))]).slice(0, POOL);
  if (ids.length === 0) return [];
  const { data, error } = await sb.from("words").select("id, term, meaning_vi").in("id", ids);
  if (error) throw error;
  const contexts = await fetchContexts(sb, ids);
  return pickDrillTargets(
    (data ?? []).map((w) => ({
      term: w.term as string,
      meaning: w.meaning_vi as string | null,
      chunks: contexts
        .filter((c) => c.word_id === w.id && c.kind === "chunk")
        .map((c) => ({ zh: c.text, vi: c.translation_vi })),
    })),
    count,
  );
}

/** Tags for the "Theo nhãn" source. */
export async function loadAllTags(sb: SupabaseClient) {
  const { data, error } = await sb.from("words").select("tags").in("status", ACTIVE_STATUSES).limit(5000);
  if (error) throw error;
  return [...new Set((data ?? []).flatMap((r) => (r.tags as string[]) ?? []))].sort((a, b) => a.localeCompare(b, "vi"));
}
