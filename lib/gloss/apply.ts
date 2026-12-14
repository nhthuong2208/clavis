import type { GlossOutput } from "@/lib/ai/prompts/gloss";
import { normalizeTerm } from "@/lib/lang/zh";

type GlossWord = { id: string; term: string; meaning_vi: string | null; extra: Record<string, unknown> | null };

/**
 * PLAN §10.7: fills only empty `meaning_vi` and `extra.han_viet`; anything already there
 * (typed by the learner or from `enrich`) is kept. Returns one patch per word that changes.
 */
export function glossPatches(words: GlossWord[], output: GlossOutput) {
  const byTerm = new Map(output.items.map((i) => [normalizeTerm(i.term), i]));
  const patches: { id: string; patch: { meaning_vi?: string; extra?: Record<string, unknown> } }[] = [];
  const missing: string[] = [];
  for (const w of words) {
    const item = byTerm.get(w.term);
    const meaning = item?.meaning_vi.trim().slice(0, 200);
    if (!item || !meaning) {
      missing.push(w.id);
      continue;
    }
    const patch: { meaning_vi?: string; extra?: Record<string, unknown> } = {};
    if (!w.meaning_vi?.trim()) patch.meaning_vi = meaning;
    const hanViet = item.han_viet.trim().toLowerCase().slice(0, 60);
    if (hanViet && !String(w.extra?.han_viet ?? "").trim()) patch.extra = { ...(w.extra ?? {}), han_viet: hanViet };
    if (Object.keys(patch).length > 0) patches.push({ id: w.id, patch });
  }
  return { patches, missing };
}
