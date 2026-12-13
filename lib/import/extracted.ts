import type { ExtractOutput } from "@/lib/ai/prompts/extract";
import { cleanReading } from "@/lib/enrich/apply";
import { normalizeTerm } from "@/lib/lang/zh";
import type { ParsedEntry } from "./parse-text";

/** Normalises `extract` output into import entries (simplified term, valid pinyin or none). */
export function normalizeExtracted(words: ExtractOutput["words"]): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  for (const w of words) {
    const term = normalizeTerm(w.term ?? "");
    if (!term || term.length > 12) continue;
    const reading = cleanReading(w.reading ?? "") ?? undefined;
    const meaning = (w.meaning_vi ?? "").replace(/\s+/g, " ").trim() || undefined;
    out.push({ term, reading, meaning });
  }
  return out;
}
