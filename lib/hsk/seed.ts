import { levelColumn, type HskLevel } from "./levels";
import type { HskEntry } from "./parse";

/** Columns the seed reads from existing `words` rows. */
export type SeedExistingWord = {
  id: string;
  term: string;
  reading: string | null;
  pos: string | null;
  level: string | null;
  extra: Record<string, unknown> | null;
  hsk_level: string | null;
  hsk_order: number | null;
};

export type SeedInsert = {
  language: "zh";
  term: string;
  reading: string;
  pos: string | null;
  level: string;
  extra: Record<string, unknown>;
  status: "catalog";
  hsk_level: HskLevel;
  hsk_order: number;
};

export type SeedUpdate = { id: string; term: string; patch: Record<string, unknown> };

/** `extra` keys owned by the seed (replaced on every run). Everything else in `extra` is left alone. */
export const HSK_EXTRA_KEYS = ["readings", "variants", "hsk_entries"] as const;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * PLAN §10.9: what `pnpm seed:hsk` has to write. Idempotent: running it on its own output
 * plans nothing. Never touches `status`, `meaning_vi`, `note` or `tags`; for existing words it
 * only fills empty `reading` / `pos` / `level` and sets the HSK columns + HSK `extra` keys.
 */
export function planSeed(entries: HskEntry[], existing: SeedExistingWord[]) {
  const byTerm = new Map(existing.map((w) => [w.term, w]));
  const inserts: SeedInsert[] = [];
  const updates: SeedUpdate[] = [];
  for (const e of entries) {
    const w = byTerm.get(e.term);
    if (!w) {
      inserts.push({
        language: "zh",
        term: e.term,
        reading: e.reading,
        pos: e.pos,
        level: levelColumn(e.hsk_level),
        extra: { ...e.extra },
        status: "catalog",
        hsk_level: e.hsk_level,
        hsk_order: e.hsk_order,
      });
      continue;
    }
    const patch: Record<string, unknown> = {};
    if (w.hsk_level !== e.hsk_level) patch.hsk_level = e.hsk_level;
    if (w.hsk_order !== e.hsk_order) patch.hsk_order = e.hsk_order;
    if (!w.reading?.trim()) patch.reading = e.reading;
    if (!w.pos?.trim() && e.pos) patch.pos = e.pos;
    if (!w.level?.trim()) patch.level = levelColumn(e.hsk_level);
    const extra = { ...(w.extra ?? {}) } as Record<string, unknown>;
    let extraChanged = false;
    for (const key of HSK_EXTRA_KEYS) {
      if (same(extra[key], e.extra[key])) continue;
      extraChanged = true;
      if (e.extra[key] === undefined) delete extra[key];
      else extra[key] = e.extra[key];
    }
    if (extraChanged) patch.extra = extra;
    if (Object.keys(patch).length > 0) updates.push({ id: w.id, term: w.term, patch });
  }
  return { inserts, updates };
}
