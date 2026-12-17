import { HSK_LEVELS, compareLevels, type HskLevel } from "@/lib/hsk/levels";
import { hasHan, normalizeTerm, stripDiacritics } from "@/lib/lang/zh";
import { parseCsvLine } from "./parse-text";

/**
 * PLAN §11.2: reads a vocabulary workbook (one sheet per HSK level) into normalised rows plus a
 * per-sheet report. Pure parsing works on a plain grid (`RawSheet`) so the script, the import
 * UI (xlsx or CSV) and tests share it; `readXlsxSheets` turns an .xlsx file into that grid.
 */

/** One worksheet as text cells (row 0 = first sheet row). */
export type RawSheet = {
  name: string;
  rows: string[][];
  /** Row indexes that contain a horizontally merged cell (group titles). */
  mergedRows?: number[];
};

export const VOCAB_FIELDS = ["stt", "term", "pinyin", "meaning_vi", "gloss_en", "han_viet", "pos", "level", "group"] as const;
export type VocabField = (typeof VOCAB_FIELDS)[number];

export const VOCAB_FIELD_LABEL: Record<VocabField, string> = {
  stt: "STT",
  term: "Từ vựng",
  pinyin: "Pinyin",
  meaning_vi: "Nghĩa",
  gloss_en: "Tiếng Anh",
  han_viet: "Hán Việt",
  pos: "Loại từ",
  level: "Cấp (theo dòng)",
  group: "Phân loại",
};

/** Field → 0-based column index. */
export type ColumnMap = Partial<Record<VocabField, number>>;

export type VocabRow = {
  stt: number | null;
  term: string;
  pinyin: string | null;
  meaning_vi: string | null;
  gloss_en: string | null;
  han_viet: string | null;
  pos: string | null;
  level: HskLevel | null;
  /** Value of a "Phân loại"/"Nhóm" column, used to pick which rows to import. */
  group: string | null;
  sheet: string;
  /** 1-based row number in the sheet, for reports. */
  row: number;
};

export type SkipReason = "no_han" | "group_title" | "no_level";

export const SKIP_REASON_LABEL: Record<SkipReason, string> = {
  no_han: "không có chữ Hán",
  group_title: "ô gộp (tiêu đề nhóm)",
  no_level: "không xác định được cấp",
};

export type SheetStatus = "ok" | "no_header" | "no_level" | "skipped";

export type SheetReport = {
  sheet: string;
  status: SheetStatus;
  level: HskLevel | null;
  /** Where the level comes from: sheet name, a per-row column, or the user's choice. */
  levelSource: "name" | "column" | "manual" | null;
  /** 1-based header row, null when not found. */
  headerRow: number | null;
  headers: string[];
  columns: ColumnMap;
  /** Rows read successfully. */
  rows: number;
  /** Blank rows (not listed individually). */
  blank: number;
  skipped: { row: number; reason: SkipReason; text: string }[];
  /** STT numbers missing between the first and last STT. */
  sttMissing: number[];
  sttDuplicate: number[];
  /** Terms listed more than once in this sheet (merged like cross-sheet duplicates). */
  repeated: string[];
  /** Cells cleaned: dictionary watermark removed, part-of-speech that looked like a meaning dropped. */
  cleaned: { watermark: number; badPos: number };
  /** Rows per level when the level comes from a column. */
  levelCounts: Partial<Record<HskLevel, number>>;
  /** Rows per value of the group column (before filtering), when the sheet has one. */
  groupCounts: Record<string, number>;
  /** Rows left out because their group wasn't selected. */
  filtered: number;
};

/** A term listed in several sheets (or twice in one); `kept` is the sheet whose level wins. */
export type CrossSheetDuplicate = { term: string; sheets: string[]; kept: string };

export type VocabParseOptions = {
  /** Column mapping per sheet (overrides the guess). */
  columns?: Record<string, ColumnMap>;
  /** Level per sheet chosen by the user, or "skip" to ignore the sheet. */
  levels?: Record<string, HskLevel | "skip">;
  /** Per sheet: only import rows whose group column has one of these values. */
  groups?: Record<string, string[]>;
};

export type VocabParseResult = {
  /** One row per term across all sheets (lowest level kept, meanings merged). */
  rows: VocabRow[];
  sheets: SheetReport[];
  duplicates: CrossSheetDuplicate[];
};

// ---------- header & level detection ----------

/** Lower-case, no diacritics, no bracketed notes: "Nghĩa (docx)" → "nghia". */
export function headerKey(text: string) {
  return stripDiacritics(text.toLowerCase())
    .replace(/đ/g, "d")
    .replace(/[（(].*?[）)]/g, " ")
    .replace(/[^a-z0-9\p{Script=Han}#]+/gu, " ")
    .trim();
}

const HEADER_NAMES: Record<Exclude<VocabField, "level">, string[]> = {
  group: ["phan loai", "nhom", "nhom tu", "category", "group"],
  stt: ["stt", "so thu tu", "no", "#", "tt", "序号"],
  term: ["tu vung", "tu", "chu han", "han tu", "tieng trung", "word", "hanzi", "词语", "词汇", "汉字"],
  pinyin: ["pinyin", "phien am", "拼音"],
  meaning_vi: ["nghia", "nghia tieng viet", "tieng viet", "y nghia", "nghia viet", "vietnamese"],
  gloss_en: ["tieng anh", "nghia tieng anh", "english", "en"],
  han_viet: ["han viet", "am han viet"],
  pos: ["loai tu", "tu loai", "词性", "pos"],
};

/** Guesses the column of each field from a header row. */
export function guessColumns(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  headers.forEach((h, i) => {
    const key = headerKey(h);
    if (!key) return;
    for (const field of Object.keys(HEADER_NAMES) as (keyof typeof HEADER_NAMES)[]) {
      if (map[field] === undefined && HEADER_NAMES[field].includes(key)) {
        map[field] = i;
        return;
      }
    }
    // "Cấp", "Cấp trong docx", "HSK", "Level": a per-row level column.
    if (map.level === undefined && /^(cap|level|hsk)\b/.test(key)) map.level = i;
  });
  return map;
}

const HEADER_SCAN_ROWS = 30;

/** First row (0-based) that has a term column and a pinyin or meaning column. */
export function findHeaderRow(rows: string[][]) {
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN_ROWS); i++) {
    const map = guessColumns(rows[i]);
    if (map.term !== undefined && (map.pinyin !== undefined || map.meaning_vi !== undefined)) return i;
  }
  return null;
}

/** "HSK1", "HSK 4", "Cấp 7-9", "hsk7–9", "HSK789" → level; null when there is none. */
export function levelFromText(text: string): HskLevel | null {
  const key = headerKey(text);
  const m = key.match(/(?:hsk|cap|level)\s*([1-9])(?:\s*(?:-|–|~|den|to)?\s*([89]))?/);
  if (!m) return null;
  const n = Number(m[1]);
  if (n >= 7) return "7-9";
  const level = String(n) as HskLevel;
  return HSK_LEVELS.includes(level) ? level : null;
}

// ---------- cell cleaning ----------

const WATERMARK = /\s*\*?\s*(?:TỪ ĐIỂN TRUNG\s*[-–]\s*VIỆT|Biên soạn bởi)[\s\S]*$/iu;
/** Words that make a Vietnamese part-of-speech label ("danh từ", "động từ", "lượng từ"…). */
const VI_POS = /(?:^|[^\p{L}])(?:danh|động|tính|phó|giới|liên|trợ|lượng|đại|số|thán|từ|ngữ)(?=$|[^\p{L}])/iu;

function clean(text: string | undefined) {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t || null;
}

/** Collapses whitespace and lower-cases, keeps tone marks (PLAN §11.3). */
export function normalizePinyin(text: string | null) {
  if (!text) return null;
  const t = text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  return t || null;
}

/** Comparison key for two pinyin spellings: no spaces, hyphens or apostrophes, lower-case. */
export function pinyinKey(text: string) {
  return text.normalize("NFC").toLowerCase().replace(/[\s\-'’·]/g, "");
}

/** Splits "a, b; c" into parts, ignoring separators inside brackets. */
export function splitMeanings(text: string) {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if ("([（".includes(ch)) depth++;
    if (")]）".includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || ch === ";" || ch === "，" || ch === "；")) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Appends the parts of `extra` that `base` doesn't already have. */
export function mergeMeanings(base: string | null, extra: string | null) {
  if (!base) return extra;
  if (!extra) return base;
  const have = new Set(splitMeanings(base).map((p) => p.toLowerCase()));
  const added = splitMeanings(extra).filter((p) => !have.has(p.toLowerCase()));
  return added.length ? `${base}; ${added.join(", ")}` : base;
}

// ---------- parsing ----------

function parseStt(text: string | null) {
  if (!text) return null;
  const n = Number(text.replace(/[^\d]/g, ""));
  return /\d/.test(text) && Number.isInteger(n) && n > 0 ? n : null;
}

function sttGaps(numbers: number[]) {
  const seen = new Set<number>();
  const duplicate: number[] = [];
  for (const n of numbers) {
    if (seen.has(n)) duplicate.push(n);
    seen.add(n);
  }
  if (!seen.size) return { missing: [], duplicate };
  const min = Math.min(...seen);
  const max = Math.max(...seen);
  const missing: number[] = [];
  for (let n = min; n <= max; n++) if (!seen.has(n)) missing.push(n);
  return { missing, duplicate };
}

function parseSheet(sheet: RawSheet, opts: VocabParseOptions): { report: SheetReport; rows: VocabRow[] } {
  const report: SheetReport = {
    sheet: sheet.name,
    status: "ok",
    level: null,
    levelSource: null,
    headerRow: null,
    headers: [],
    columns: {},
    rows: 0,
    blank: 0,
    skipped: [],
    sttMissing: [],
    sttDuplicate: [],
    repeated: [],
    cleaned: { watermark: 0, badPos: 0 },
    levelCounts: {},
    groupCounts: {},
    filtered: 0,
  };
  const chosen = opts.levels?.[sheet.name];
  if (chosen === "skip") return { report: { ...report, status: "skipped" }, rows: [] };

  const headerIdx = findHeaderRow(sheet.rows);
  if (headerIdx === null) return { report: { ...report, status: "no_header" }, rows: [] };
  report.headerRow = headerIdx + 1;
  report.headers = sheet.rows[headerIdx].map((h) => h.trim());
  const columns = opts.columns?.[sheet.name] ?? guessColumns(sheet.rows[headerIdx]);
  report.columns = columns;
  if (columns.term === undefined) return { report: { ...report, status: "no_header" }, rows: [] };

  const nameLevel = levelFromText(sheet.name);
  if (chosen) Object.assign(report, { level: chosen, levelSource: "manual" });
  else if (nameLevel) Object.assign(report, { level: nameLevel, levelSource: "name" });
  else if (columns.level !== undefined) report.levelSource = "column";
  else return { report: { ...report, status: "no_level" }, rows: [] };

  const merged = new Set(sheet.mergedRows ?? []);
  const cell = (cells: string[], field: VocabField) => {
    const i = columns[field];
    return i === undefined ? null : clean(cells[i]);
  };
  const rows: VocabRow[] = [];
  const seen = new Set<string>();
  const stts: number[] = [];

  for (let i = headerIdx + 1; i < sheet.rows.length; i++) {
    const cells = sheet.rows[i];
    const nonEmpty = cells.filter((c) => c.trim()).length;
    if (!nonEmpty) {
      report.blank++;
      continue;
    }
    const rowNo = i + 1;
    if (merged.has(i) && nonEmpty <= 1) {
      report.skipped.push({ row: rowNo, reason: "group_title", text: cells.find((c) => c.trim())!.trim().slice(0, 60) });
      continue;
    }
    // STT gaps describe the file itself, so every row counts (even filtered ones).
    const stt = parseStt(cell(cells, "stt"));
    if (stt !== null) stts.push(stt);
    // Rows of groups the user didn't pick are left out before any other check.
    const group = cell(cells, "group");
    if (group) report.groupCounts[group] = (report.groupCounts[group] ?? 0) + 1;
    const allowed = opts.groups?.[sheet.name];
    if (allowed && !(group && allowed.includes(group))) {
      report.filtered++;
      continue;
    }
    const rawTerm = cell(cells, "term") ?? "";
    const preview = rawTerm || cells.find((c) => c.trim())!.trim();
    const term = normalizeTerm(rawTerm.replace(/\d+$/, ""));
    if (!term || !hasHan(term)) {
      report.skipped.push({ row: rowNo, reason: "no_han", text: preview.slice(0, 60) });
      continue;
    }
    const level = report.levelSource === "column" ? levelFromText(cell(cells, "level") ?? "") : report.level;
    if (!level) {
      report.skipped.push({ row: rowNo, reason: "no_level", text: term });
      continue;
    }
    const repeated = seen.has(term);
    if (repeated) report.repeated.push(term);
    seen.add(term);

    const strip = (value: string | null) => {
      if (!value || !WATERMARK.test(value)) return value;
      report.cleaned.watermark++;
      return clean(value.replace(WATERMARK, ""));
    };
    let pos = cell(cells, "pos");
    // A part-of-speech cell holding a Vietnamese meaning ("yêu, thích, ưa") is a data slip.
    if (pos && !hasHan(pos) && !VI_POS.test(pos)) {
      report.cleaned.badPos++;
      pos = null;
    }
    rows.push({
      stt,
      term,
      pinyin: normalizePinyin(cell(cells, "pinyin")),
      meaning_vi: strip(cell(cells, "meaning_vi")),
      gloss_en: strip(cell(cells, "gloss_en")),
      han_viet: strip(cell(cells, "han_viet")),
      pos,
      level,
      group,
      sheet: sheet.name,
      row: rowNo,
    });
    if (report.levelSource === "column" && !repeated) report.levelCounts[level] = (report.levelCounts[level] ?? 0) + 1;
  }
  const gaps = sttGaps(stts);
  report.sttMissing = gaps.missing;
  report.sttDuplicate = gaps.duplicate;
  report.rows = seen.size;
  return { report, rows };
}

/** Parses every sheet, then merges terms found in several sheets (lowest level wins, meanings merged). */
export function parseVocabSheets(sheets: RawSheet[], opts: VocabParseOptions = {}): VocabParseResult {
  const reports: SheetReport[] = [];
  const all: VocabRow[] = [];
  for (const sheet of sheets) {
    const { report, rows } = parseSheet(sheet, opts);
    reports.push(report);
    all.push(...rows);
  }
  const byTerm = new Map<string, VocabRow[]>();
  for (const row of all) byTerm.set(row.term, [...(byTerm.get(row.term) ?? []), row]);

  const rows: VocabRow[] = [];
  const duplicates: CrossSheetDuplicate[] = [];
  for (const [term, group] of byTerm) {
    const sorted = [...group].sort((a, b) => compareLevels(a.level!, b.level!));
    const main = { ...sorted[0] };
    for (const other of sorted.slice(1)) {
      main.meaning_vi = mergeMeanings(main.meaning_vi, other.meaning_vi);
      main.gloss_en = mergeMeanings(main.gloss_en, other.gloss_en);
      main.pinyin ??= other.pinyin;
      main.han_viet ??= other.han_viet;
      main.pos ??= other.pos;
    }
    if (new Set(group.map((r) => r.sheet)).size > 1) duplicates.push({ term, sheets: group.map((r) => r.sheet), kept: main.sheet });
    rows.push(main);
  }
  return { rows, sheets: reports, duplicates };
}

// ---------- loaders ----------

/** A CSV/TSV file as one sheet (tab-separated when the first non-empty line has tabs). */
export function csvToSheet(name: string, text: string): RawSheet {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const first = lines.find((l) => l.trim()) ?? "";
  const delimiter = first.includes("\t") ? "\t" : first.includes(";") && !first.includes(",") ? ";" : ",";
  return { name, rows: lines.map((l) => (l.trim() ? parseCsvLine(l, delimiter) : [])) };
}

type ExcelCellValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | Date
  | { richText: { text: string }[] }
  | { text: unknown; hyperlink: string }
  | { formula?: string; sharedFormula?: string; result?: unknown }
  | { error: string };

/** Text of an exceljs cell value (rich text, hyperlinks and formula results included). */
export function cellText(value: ExcelCellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ("richText" in value) return value.richText.map((r) => r.text).join("");
  if ("hyperlink" in value) return cellText(value.text as ExcelCellValue);
  if ("result" in value) return cellText(value.result as ExcelCellValue);
  return "";
}

/** Reads an .xlsx file into plain grids; merged-cell copies are blanked and their rows flagged. */
export async function readXlsxSheets(data: ArrayBuffer | Uint8Array): Promise<RawSheet[]> {
  const mod = await import("exceljs");
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const wb = new ExcelJS.Workbook();
  // exceljs' types predate the generic Buffer; any ArrayBuffer-backed buffer works.
  await wb.xlsx.load((data instanceof Uint8Array ? data : new Uint8Array(data)) as never);
  return wb.worksheets
    .filter((ws) => ws.state !== "hidden" && ws.state !== "veryHidden")
    .map((ws) => {
      const rows: string[][] = [];
      const mergedRows = new Set<number>();
      const width = ws.columnCount;
      for (let r = 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const cells: string[] = [];
        for (let c = 1; c <= width; c++) {
          const cell = row.getCell(c);
          if (cell.isMerged && cell.master.address !== cell.address) {
            if (cell.master.row === cell.row) mergedRows.add(r - 1);
            cells.push("");
          } else cells.push(cellText(cell.value as ExcelCellValue));
        }
        rows.push(cells);
      }
      return { name: ws.name, rows, mergedRows: [...mergedRows] };
    });
}
