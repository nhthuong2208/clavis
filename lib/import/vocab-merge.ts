import { pinyinKey, type VocabRow } from "./xlsx-vocab";

/**
 * PLAN §11.3: merges rows read from a vocabulary file into `words`, matched by normalised term.
 * Pure planner (shared by `pnpm import:vocab` and the import page); idempotent and never
 * overwrites what is already filled in.
 */

/** Tags of words the file adds outside the HSK 3.0 (2025) list. */
export const FILE_TAG = "file-hsk";
export const OUTSIDE_HSK_TAG = "ngoài HSK 2025";

/** Columns the planner reads from existing `words` rows. */
export type MergeExistingWord = {
  id: string;
  term: string;
  reading: string | null;
  meaning_vi: string | null;
  pos: string | null;
  extra: Record<string, unknown> | null;
  hsk_level: string | null;
};

export type MergeInsert = {
  language: "zh";
  term: string;
  reading: string | null;
  meaning_vi: string | null;
  pos: string | null;
  extra: Record<string, unknown>;
  tags: string[];
  status: "catalog";
  hsk_level: null;
};

export type MergeUpdate = { id: string; term: string; patch: Record<string, unknown> };

export type PinyinDiff = { term: string; reading: string; file: string };

export type MergeReport = {
  /** File rows whose term is already in the library (HSK list or the user's own words). */
  matched: number;
  matchedHsk: number;
  inserted: number;
  /** Matched words whose file pinyin differs from the stored reading (kept in `extra.pinyin_alt`). */
  pinyinDiff: PinyinDiff[];
  /** How many matched words get each field filled. */
  filled: Record<"meaning_vi" | "gloss_en" | "han_viet" | "pos" | "reading" | "pinyin_alt", number>;
  /** Matched words with nothing to change (already merged before). */
  unchanged: number;
};

export type MergePlan = { inserts: MergeInsert[]; updates: MergeUpdate[]; report: MergeReport };

const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());

/** `extra` keys describing where the row came from in the file (replaced on every run). */
function fileExtra(row: VocabRow): Record<string, unknown> {
  return { file_level: row.level, file_stt: row.stt };
}

function knownReadings(w: MergeExistingWord) {
  const extra = w.extra ?? {};
  const list = [w.reading, ...((extra.readings as string[]) ?? []), ...((extra.variants as string[]) ?? [])];
  return new Set(list.filter((r): r is string => !!r).map(pinyinKey));
}

export function planVocabMerge(rows: VocabRow[], existing: MergeExistingWord[]): MergePlan {
  const byTerm = new Map(existing.map((w) => [w.term, w]));
  const inserts: MergeInsert[] = [];
  const updates: MergeUpdate[] = [];
  const report: MergeReport = {
    matched: 0,
    matchedHsk: 0,
    inserted: 0,
    pinyinDiff: [],
    filled: { meaning_vi: 0, gloss_en: 0, han_viet: 0, pos: 0, reading: 0, pinyin_alt: 0 },
    unchanged: 0,
  };

  for (const row of rows) {
    const w = byTerm.get(row.term);
    if (!w) {
      const extra: Record<string, unknown> = { ...fileExtra(row) };
      if (row.gloss_en) extra.gloss_en = row.gloss_en;
      if (row.han_viet) extra.han_viet = row.han_viet;
      if (row.meaning_vi) extra.meaning_source = "file";
      inserts.push({
        language: "zh",
        term: row.term,
        reading: row.pinyin,
        meaning_vi: row.meaning_vi,
        pos: row.pos,
        extra,
        tags: [FILE_TAG, OUTSIDE_HSK_TAG],
        status: "catalog",
        hsk_level: null,
      });
      byTerm.set(row.term, { id: "", term: row.term, reading: row.pinyin, meaning_vi: null, pos: null, extra, hsk_level: null });
      continue;
    }

    report.matched++;
    if (w.hsk_level) report.matchedHsk++;
    const patch: Record<string, unknown> = {};
    const before = w.extra ?? {};
    const extra: Record<string, unknown> = { ...before };

    if (blank(w.meaning_vi) && row.meaning_vi) {
      patch.meaning_vi = row.meaning_vi;
      extra.meaning_source = "file";
      report.filled.meaning_vi++;
    } else if (row.meaning_vi && w.meaning_vi === row.meaning_vi) {
      extra.meaning_source = "file";
    }
    if (blank(w.pos) && row.pos) {
      patch.pos = row.pos;
      report.filled.pos++;
    }
    if (blank(extra.gloss_en) && row.gloss_en) {
      extra.gloss_en = row.gloss_en;
      report.filled.gloss_en++;
    }
    if (blank(extra.han_viet) && row.han_viet) {
      extra.han_viet = row.han_viet;
      report.filled.han_viet++;
    }
    if (row.pinyin) {
      if (blank(w.reading)) {
        patch.reading = row.pinyin;
        report.filled.reading++;
      } else if (!knownReadings(w).has(pinyinKey(row.pinyin))) {
        report.pinyinDiff.push({ term: w.term, reading: w.reading!, file: row.pinyin });
        if (extra.pinyin_alt !== row.pinyin) {
          extra.pinyin_alt = row.pinyin;
          report.filled.pinyin_alt++;
        }
      }
    }
    Object.assign(extra, fileExtra(row));
    if (JSON.stringify(extra) !== JSON.stringify(before)) patch.extra = extra;

    if (Object.keys(patch).length) updates.push({ id: w.id, term: w.term, patch });
    else report.unchanged++;
  }
  report.inserted = inserts.length;
  return { inserts, updates, report };
}
