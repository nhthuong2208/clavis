/**
 * PLAN §11.6 — `pnpm build:similar <path/to/makemeahanzi/dictionary.txt>`
 * Builds data/chars/similar.json: for every character of the HSK 3.0 list (+ every character a
 * file or the user added, if present in the dictionary), the ~10 most look-alike characters among
 * the HSK characters. Look-alike = shared components (Make Me a Hanzi decompositions), same
 * radical, close stroke count (hanzi-writer-data). No AI. See data/chars/SOURCE.md.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { groupHskRows, parseHskCsv } from "../lib/hsk/parse";
import { similarityScore, type CharInfo } from "../lib/write/similar-score";

const SIMILAR_PER_CHAR = 10;
const IDS_OPERATORS = /[⿰-⿻？]/u;

type DictEntry = { character: string; decomposition?: string; radical?: string };

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function main() {
  const dictPath = process.argv[2];
  if (!dictPath) fail("Usage: pnpm build:similar <makemeahanzi/dictionary.txt>");
  const dict = new Map<string, DictEntry>();
  for (const line of readFileSync(dictPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const e = JSON.parse(line) as DictEntry;
    dict.set(e.character, e);
  }

  const terms = groupHskRows(parseHskCsv(readFileSync(join(process.cwd(), "data/hsk/hsk30-2025.csv"), "utf8")));
  const hskChars = [...new Set(terms.flatMap((t) => [...t.term]))].filter((c) => /\p{Script=Han}/u.test(c));

  const strokes = (ch: string) => {
    try {
      const data = JSON.parse(readFileSync(join(process.cwd(), "node_modules/hanzi-writer-data", `${ch}.json`), "utf8"));
      return (data.strokes as unknown[]).length;
    } catch {
      return null;
    }
  };
  const parts = (ch: string) =>
    [...(dict.get(ch)?.decomposition ?? "")].filter((c) => !IDS_OPERATORS.test(c) && c !== ch);
  const deep = (ch: string, seen = new Set<string>()): Set<string> => {
    for (const p of parts(ch)) {
      if (seen.has(p)) continue;
      seen.add(p);
      deep(p, seen);
    }
    return seen;
  };
  const info = (ch: string): CharInfo => {
    const decomposition = dict.get(ch)?.decomposition ?? "";
    return {
      char: ch,
      parts: new Set(parts(ch)),
      deep: deep(ch),
      radical: dict.get(ch)?.radical ?? null,
      strokes: strokes(ch),
      layout: IDS_OPERATORS.test(decomposition[0] ?? "") && decomposition[0] !== "？" ? decomposition[0] : null,
    };
  };

  const pool = hskChars.map(info);
  const out: Record<string, string[]> = {};
  let empty = 0;
  for (const target of pool) {
    const ranked = pool
      .filter((c) => c.char !== target.char)
      .map((c) => ({ c: c.char, s: similarityScore(target, c) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.c.localeCompare(b.c))
      .slice(0, SIMILAR_PER_CHAR)
      .map((x) => x.c);
    if (ranked.length === 0) empty++;
    out[target.char] = ranked;
  }
  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(process.cwd(), "data/chars/similar.json"), JSON.stringify(sorted) + "\n");
  console.log(`✓ ${Object.keys(sorted).length} characters (${empty} without look-alikes) → data/chars/similar.json`);
  for (const ch of ["待", "已", "己", "人", "我", "买", "日"]) console.log(`  ${ch}: ${(sorted[ch] ?? []).join("")}`);
}

main();
