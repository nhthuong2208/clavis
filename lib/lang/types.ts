/**
 * Everything the app needs to know about one target language (PLAN Phase 6: prepare a
 * second language). `words.language` holds `code`; per-language fields live in `words.extra`.
 * Chinese is the only pack so far (lib/lang/zh.ts); new languages implement this interface
 * and register in lib/lang/index.ts.
 */
export interface LanguagePack {
  /** BCP-47-ish code stored in `words.language`, e.g. "zh". */
  code: string;
  /** Name shown in the UI (Vietnamese). */
  name: string;
  /** `lang` attribute for terms in the UI and the speech-synthesis voice. */
  htmlLang: string;
  speechLang: string;
  /** Name of the reading system ("pinyin", "furigana", …), or null if the script is phonetic. */
  readingName: string | null;
  /** Does the text contain this language's script (used to find terms in pasted lines)? */
  hasScript(text: string): boolean;
  /** Canonical form before saving / de-duplicating. */
  normalizeTerm(raw: string): string;
  /** Reading generated offline, or null when the language has none. */
  toReading(term: string): string | null;
  /** Reading normalised for search ("zhùyì" → "zhuyi"). */
  plainReading(reading: string): string;
  /** Extra fields kept in `words.extra`, with Vietnamese labels (e.g. Hán Việt). */
  extraFields: { key: string; label: string }[];
}
