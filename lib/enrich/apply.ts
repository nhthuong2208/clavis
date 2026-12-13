import type { EnrichItem } from "@/lib/ai/prompts/enrich";
import type { Word, WordExtra } from "@/lib/db/types";
import { hasHan, normalizeTerm, numericToToneMarks } from "@/lib/lang/zh";

const PINYIN_CHARS = /^[a-zA-Züüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ1-5\s'’·-]+$/;

export type EnrichWordPatch = {
  reading: string | null;
  meaning_vi: string | null;
  pos: string | null;
  level: string | null;
  extra: WordExtra;
  note: string | null;
  enriched: true;
};

export type EnrichContextRow = {
  word_id: string;
  kind: "chunk" | "example";
  text: string;
  reading: string | null;
  translation_vi: string | null;
  source: "ai";
};

const clean = (s: string | null | undefined) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t || null;
};

/** AI pinyin, tone numbers converted; null when it does not look like pinyin. */
export function cleanReading(reading: string) {
  const t = clean(reading);
  if (!t || !PINYIN_CHARS.test(t)) return null;
  return numericToToneMarks(t);
}

export function hskLevel(hsk: number | null) {
  return hsk !== null && Number.isInteger(hsk) && hsk >= 1 && hsk <= 9 ? `HSK${hsk}` : null;
}

/**
 * Turns an `enrich` answer into word patches + AI contexts (PLAN §4.1).
 * - Pinyin: AI wins when it looks valid (handles polyphones); otherwise keep the existing one.
 * - Meaning, Hán Việt, POS, level, note: only fill what the user has not written.
 * - Items are matched by normalised term; words without an item are reported as missing.
 */
export function buildEnrichUpdates(
  words: Pick<Word, "id" | "term" | "reading" | "meaning_vi" | "pos" | "level" | "extra" | "note">[],
  items: EnrichItem[],
  userContexts: { word_id: string; text: string }[] = [],
) {
  const byTerm = new Map<string, EnrichItem>();
  for (const item of items) {
    const term = normalizeTerm(item.term);
    if (term && !byTerm.has(term)) byTerm.set(term, item);
  }

  const updates: { id: string; patch: EnrichWordPatch }[] = [];
  const contexts: EnrichContextRow[] = [];
  const missing: string[] = [];

  for (const word of words) {
    const item = byTerm.get(word.term);
    if (!item) {
      missing.push(word.id);
      continue;
    }
    const extra: WordExtra = { ...(word.extra ?? {}) };
    if (!clean(String(extra.han_viet ?? ""))) {
      const hv = clean(item.han_viet)?.toLowerCase();
      if (hv) extra.han_viet = hv;
    }
    updates.push({
      id: word.id,
      patch: {
        reading: cleanReading(item.reading) ?? word.reading,
        meaning_vi: clean(word.meaning_vi) ?? clean(item.meaning_vi),
        pos: clean(word.pos) ?? clean(item.pos),
        level: clean(word.level) ?? hskLevel(item.hsk),
        extra,
        note: clean(word.note) ?? clean(item.note),
        enriched: true,
      },
    });

    const seen = new Set(userContexts.filter((c) => c.word_id === word.id).map((c) => c.text.trim()));
    const add = (kind: EnrichContextRow["kind"], list: EnrichItem["chunks"], max: number) => {
      let n = 0;
      for (const p of list) {
        const text = clean(p.zh);
        if (!text || !hasHan(text) || seen.has(text) || n >= max) continue;
        seen.add(text);
        n++;
        contexts.push({
          word_id: word.id,
          kind,
          text,
          reading: clean(p.py),
          translation_vi: clean(p.vi),
          source: "ai",
        });
      }
    };
    add("chunk", item.chunks, 4);
    add("example", item.examples, 3);
  }

  return { updates, contexts, missing };
}
