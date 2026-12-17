import { Converter } from "opencc-js/t2cn";
import { convert as convertNumericPinyin, pinyin } from "pinyin-pro";

/** Traditional (incl. Taiwan/HK variants) → Simplified (mainland). */
const toSimplifiedRaw = Converter({ from: "t", to: "cn" });
const twToSimplified = Converter({ from: "tw", to: "cn" });

const HAN = /\p{Script=Han}/u;
const NON_HAN_EDGES = /^[^\p{Script=Han}]+|[^\p{Script=Han}]+$/gu;

export function hasHan(text: string) {
  return HAN.test(text);
}

/** True when the string consists only of Han characters (plus the 〇 digit). */
export function isHanOnly(text: string) {
  return text.length > 0 && /^[\p{Script=Han}〇]+$/u.test(text);
}

/**
 * OpenCC treats 著 as the traditional form of 着, but in these words it is the standard simplified
 * 著 (zhù): 显著, 著名, 专著… Restored after conversion. Words where 着 is also valid (合着, 有着,
 * 大着) are left out on purpose.
 */
const ZHU_WORDS = [
  "显著", "著称", "专著", "土著", "编著", "原著", "论著", "卓著", "著名", "著作", "名著", "巨著",
  "遗著", "译著", "拙著", "昭著", "著述", "著书", "著者", "著录", "撰著", "杰著",
];
const ZHU_FIXES = ZHU_WORDS.map((w) => [w.replace(/著/g, "着"), w] as const);

export function toSimplified(text: string) {
  let out = twToSimplified(toSimplifiedRaw(text));
  if (out.includes("着")) for (const [wrong, right] of ZHU_FIXES) out = out.replaceAll(wrong, right);
  return out;
}

/**
 * Canonical form of a term before saving or de-duplicating:
 * trim, Traditional → Simplified, drop non-Han characters at both ends,
 * remove inner whitespace.
 */
export function normalizeTerm(raw: string) {
  return toSimplified(raw.normalize("NFC"))
    .replace(NON_HAN_EDGES, "")
    .replace(/\s+/g, "");
}

/**
 * Dictionary-style pinyin with tone marks. No tone sandhi (一 yī, 不 bù).
 * Words up to 4 characters are written joined ("zhùyì"); longer phrases keep spaces.
 */
export function toPinyin(term: string) {
  const syllables = pinyin(term, { toneType: "symbol", toneSandhi: false, type: "array" });
  return term.length <= 4 ? syllables.join("") : syllables.join(" ");
}

/** Lower-case pinyin without tones or spaces, for search and comparisons ("zhuyi"). */
export function plainPinyin(reading: string) {
  return stripDiacritics(reading.toLowerCase())
    .replace(/ü|v/g, "u")
    .replace(/[^a-z]/g, "");
}

/** Toneless pinyin computed from the characters themselves. */
export function plainPinyinOf(term: string) {
  return pinyin(term, { toneType: "none", toneSandhi: false, type: "array" })
    .join("")
    .replace(/ü|v/g, "u")
    .replace(/[^a-z]/g, "");
}

/** "zhu4yi4" / "zhu4 yi4" / "nv3" → "zhùyì" / "zhù yì" / "nǚ". Leaves tone-marked input unchanged. */
export function numericToToneMarks(reading: string) {
  return reading.replace(/([a-züv:]+)([0-5])/gi, (_m, syl: string, tone: string) =>
    convertNumericPinyin(`${syl.replace(/u:/gi, "v")}${tone}`),
  );
}

/** Removes Vietnamese/pinyin diacritics: "chú ý" → "chu y", "zhùyì" → "zhuyi". */
export function stripDiacritics(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/** Lower-case, diacritic-free, whitespace-collapsed text for fuzzy search. */
export function searchKey(text: string) {
  return stripDiacritics(text.toLowerCase()).replace(/\s+/g, " ").trim();
}

/** Chinese (Simplified) language pack — see lib/lang/types.ts. */
export const zhPack = {
  code: "zh",
  name: "Tiếng Trung",
  htmlLang: "zh",
  speechLang: "zh-CN",
  readingName: "pinyin",
  hasScript: hasHan,
  normalizeTerm,
  toReading: toPinyin,
  plainReading: plainPinyin,
  extraFields: [
    { key: "han_viet", label: "Hán Việt" },
    { key: "traditional", label: "Phồn thể" },
    { key: "measure_word", label: "Lượng từ" },
  ],
} satisfies import("./types").LanguagePack;
