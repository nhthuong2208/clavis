import {
  isHanOnly,
  normalizeTerm,
  numericToToneMarks,
  plainPinyin,
  plainPinyinOf,
} from "@/lib/lang/zh";

export type ParsedEntry = {
  /** Normalised simplified term. */
  term: string;
  reading?: string;
  meaning?: string;
};

export type ParseResult = {
  entries: ParsedEntry[];
  /** Non-empty lines that contained no Chinese term. */
  skipped: string[];
  /** Number of entries merged because the same term appeared more than once. */
  merged: number;
};

const BULLET = /^\s*(?:[-*•·▪◦]|\d+\s*[.)、:]|\(\d+\)|[①-⑳])\s*/u;
const LEADING_SEPARATORS = /^[\s\-–—:：=|>→,，;；]+/u;
const HAN_GROUPS_ONLY = /^[\p{Script=Han}〇]+(?:[\s、，,;；/／]+[\p{Script=Han}〇]+)*$/u;
const HAN_GROUP_SPLIT = /[\s、，,;；/／]+/u;
const LEADING_HAN = /^([\p{Script=Han}〇]+)([\s\S]*)$/u;

/** Characters only pinyin uses (macron/caron vowels); Vietnamese never does. */
const PINYIN_ONLY_MARKS = /[āēīōūǖǎěǐǒǔǚ]/i;
/** Characters only Vietnamese uses. */
const VIETNAMESE_ONLY = /[ăâêôơưđạảãặẳẵậẩẫẹẻẽệểễịỉĩọỏõộổỗợởỡụủũựửữỳỵỷỹ]/i;
const PINYIN_TOKEN = /^[a-zA-Züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ:]+[1-5]?(?:[a-zA-Züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ:]+[1-5]?)*$/;

function stripHtml(text: string) {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function cleanMeaning(text: string | undefined) {
  const cleaned = (text ?? "").replace(LEADING_SEPARATORS, "").replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

/**
 * Is `candidate` the pinyin of `term`? Accepts tone marks, tone numbers, spaces.
 * Matches when the toneless form equals pinyin-pro's reading, or when it uses
 * pinyin-only tone marks / numbers (covers polyphones pinyin-pro guesses differently).
 */
export function looksLikeReadingOf(candidate: string, term: string) {
  const tokens = candidate.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || !tokens.every((t) => PINYIN_TOKEN.test(t))) return false;
  if (VIETNAMESE_ONLY.test(candidate)) return false;
  if (plainPinyin(candidate) === plainPinyinOf(term)) return true;
  return PINYIN_ONLY_MARKS.test(candidate) || /[a-z][1-5]/i.test(candidate);
}

function formatReading(reading: string) {
  return numericToToneMarks(reading.trim().replace(/\s+/g, " "));
}

/** Splits the text after a term into optional reading + meaning. */
function splitRest(term: string, rest: string): Omit<ParsedEntry, "term"> {
  let text = rest.replace(LEADING_SEPARATORS, "");

  // "(zhùyì) chú ý" / "[zhu4 yi4]: chú ý"
  const bracket = text.match(/^[(（[【]([^)）\]】]+)[)）\]】]([\s\S]*)$/u);
  if (bracket && looksLikeReadingOf(bracket[1], term)) {
    return { reading: formatReading(bracket[1]), meaning: cleanMeaning(bracket[2]) };
  }

  // "zhùyì chú ý" / "zhu4 yi4 - để ý": take the longest leading run of tokens that is a reading.
  const tokens = text.split(/\s+/);
  const maxTokens = Math.min(tokens.length, Math.max(term.length, 1));
  for (let k = maxTokens; k >= 1; k--) {
    const candidate = tokens.slice(0, k).join(" ").replace(/[,，;；:：]$/, "");
    if (looksLikeReadingOf(candidate, term)) {
      return { reading: formatReading(candidate), meaning: cleanMeaning(tokens.slice(k).join(" ")) };
    }
  }

  text = text.trim();
  return { meaning: cleanMeaning(text) };
}

/** Minimal CSV line parser (handles "quoted, fields" and "" escapes). */
export function parseCsvLine(line: string, delimiter = ","): string[] {
  const fields: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"' && current.trim() === "") {
      quoted = true;
      current = "";
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function fromFields(fields: string[]): ParsedEntry[] {
  const [first = "", ...rest] = fields.map((f) => stripHtml(f).trim());
  const terms = first.split(HAN_GROUP_SPLIT).map(normalizeTerm).filter(Boolean);
  if (terms.length === 0) return [];
  if (terms.length > 1) return terms.map((term) => ({ term }));

  const term = terms[0];
  let reading: string | undefined;
  let meaningFields = rest.filter(Boolean);
  if (meaningFields[0] && looksLikeReadingOf(meaningFields[0], term)) {
    reading = formatReading(meaningFields[0]);
    meaningFields = meaningFields.slice(1);
  }
  return [{ term, reading, meaning: cleanMeaning(meaningFields.join(", ")) }];
}

/** Parses one line into zero or more entries. */
export function parseLine(rawLine: string): ParsedEntry[] {
  const line = stripHtml(rawLine).replace(BULLET, "").trim();
  if (!line || line.startsWith("#") || !/\p{Script=Han}/u.test(line)) return [];

  // "注意 认识 了解" / "注意、认识" → several terms, no meaning.
  if (HAN_GROUPS_ONLY.test(line)) {
    return line.split(HAN_GROUP_SPLIT).map(normalizeTerm).filter(Boolean).map((term) => ({ term }));
  }

  // Anki export / TSV.
  if (rawLine.includes("\t")) {
    return fromFields(rawLine.replace(BULLET, "").split("\t"));
  }

  // CSV: first comma-separated field is a bare Chinese term.
  const commaIndex = line.indexOf(",");
  if (commaIndex > 0) {
    const firstField = line.slice(0, commaIndex).trim().replace(/^"|"$/g, "");
    if (isHanOnly(firstField)) return fromFields(parseCsvLine(line));
  }

  const match = line.match(LEADING_HAN);
  if (!match) {
    // Han appears later in the line (e.g. "Từ: 注意"): take the first Han run as the term.
    const inner = line.match(/[\p{Script=Han}〇]+/u);
    return inner ? [{ term: normalizeTerm(inner[0]) }].filter((e) => e.term) : [];
  }
  const term = normalizeTerm(match[1]);
  if (!term) return [];
  return [{ term, ...splitRest(term, match[2]) }];
}

/** Merges entries with the same term, keeping the first and filling gaps from later ones. */
export function mergeDuplicates(entries: ParsedEntry[]) {
  const byTerm = new Map<string, ParsedEntry>();
  let merged = 0;
  for (const entry of entries) {
    const existing = byTerm.get(entry.term);
    if (!existing) {
      byTerm.set(entry.term, { ...entry });
      continue;
    }
    merged++;
    existing.reading ??= entry.reading;
    existing.meaning ??= entry.meaning;
  }
  return { entries: [...byTerm.values()], merged };
}

/** Parses pasted text or a TXT/CSV/TSV/Anki export. */
export function parseText(text: string): ParseResult {
  const all: ParsedEntry[] = [];
  const skipped: string[] = [];
  for (const rawLine of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const entries = parseLine(rawLine);
    if (entries.length === 0) {
      if (!rawLine.trim().startsWith("#")) skipped.push(rawLine.trim());
      continue;
    }
    all.push(...entries);
  }
  const { entries, merged } = mergeDuplicates(all);
  return { entries, skipped, merged };
}
