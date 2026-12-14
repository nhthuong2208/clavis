import { normalizeTerm } from "@/lib/lang/zh";
import { compareLevels, type HskLevel } from "./levels";

/** One row of `data/hsk/hsk30-2025.csv`. */
export type HskRow = {
  order: number;
  level: HskLevel;
  /** Extra levels in brackets: `一级（四级）` → ["4"] (more senses tested later). */
  alsoLevels: HskLevel[];
  /** Term with the homograph digit removed (`本1` → `本`). */
  term: string;
  reading: string;
  pos: string | null;
};

const LEVEL_NAMES: Record<string, HskLevel> = {
  一级: "1",
  二级: "2",
  三级: "3",
  四级: "4",
  五级: "5",
  六级: "6",
  "七-九级": "7-9",
};

function parseLevel(raw: string, order: number): { level: HskLevel; also: HskLevel[] } {
  const names = raw.replace(/[（(]/g, "|").replace(/[）)]/g, "").split("|").map((s) => s.trim()).filter(Boolean);
  const levels = names.map((n) => {
    const level = LEVEL_NAMES[n];
    if (!level) throw new Error(`HSK row ${order}: unknown level "${raw}"`);
    return level;
  });
  return { level: levels[0], also: levels.slice(1) };
}

/** Parses the syllabus CSV (header `No.,级别,词语,拼音,词性`). Throws on malformed rows. */
export function parseHskCsv(text: string): HskRow[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const header = lines.shift()?.split(",").map((h) => h.trim());
  if (header?.join(",") !== "No.,级别,词语,拼音,词性") throw new Error(`Unexpected HSK header: ${header?.join(",")}`);
  return lines.map((line, i) => {
    const cols = line.split(",");
    if (cols.length !== 5) throw new Error(`HSK line ${i + 2}: expected 5 columns, got ${cols.length}`);
    const [no, levelRaw, termRaw, reading, pos] = cols.map((c) => c.trim());
    const order = Number(no);
    if (!Number.isInteger(order)) throw new Error(`HSK line ${i + 2}: bad number "${no}"`);
    const { level, also } = parseLevel(levelRaw, order);
    const term = normalizeTerm(termRaw.replace(/\d+$/, ""));
    if (!term || !reading) throw new Error(`HSK row ${order}: empty term or reading`);
    return { order, level, alsoLevels: also, term, reading, pos: pos || null };
  });
}

/** Seed shape of one `words` row (PLAN §10.3: one row per term). */
export type HskEntry = {
  term: string;
  reading: string;
  pos: string | null;
  hsk_level: HskLevel;
  hsk_order: number;
  /** HSK-owned keys merged into `words.extra`. */
  extra: {
    /** Other readings of the same characters (polyphones: 得 de / dé / děi). */
    readings?: string[];
    /** Alternative spellings of the main reading (谁 shéi/shuí → ["shuí"]). */
    variants?: string[];
    /** Every syllabus row for this term when there is more than one. */
    hsk_entries?: { order: number; level: HskLevel; reading: string; pos: string | null }[];
  };
};

/**
 * One entry per term: lowest level / number wins; other readings go to `extra.readings`,
 * `a/b` spellings to `extra.variants`, and all rows to `extra.hsk_entries` when merged.
 */
export function groupHskRows(rows: HskRow[]): HskEntry[] {
  const byTerm = new Map<string, HskRow[]>();
  for (const r of rows) byTerm.set(r.term, [...(byTerm.get(r.term) ?? []), r]);
  const entries: HskEntry[] = [];
  for (const [term, group] of byTerm) {
    group.sort((a, b) => compareLevels(a.level, b.level) || a.order - b.order);
    const [main] = group;
    const spellings = (r: HskRow) => r.reading.split("/").map((s) => s.trim()).filter(Boolean);
    const [reading, ...variants] = spellings(main);
    const readings = [...new Set(group.slice(1).flatMap(spellings))].filter((r) => r !== reading && !variants.includes(r));
    const extra: HskEntry["extra"] = {};
    if (readings.length) extra.readings = readings;
    if (variants.length) extra.variants = variants;
    if (group.length > 1) {
      extra.hsk_entries = group.map((r) => ({ order: r.order, level: r.level, reading: r.reading, pos: r.pos }));
    }
    entries.push({ term, reading, pos: main.pos, hsk_level: main.level, hsk_order: main.order, extra });
  }
  return entries.sort((a, b) => a.hsk_order - b.hsk_order);
}
