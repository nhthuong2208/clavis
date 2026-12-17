/**
 * PLAN §11.2–11.3 — `pnpm import:vocab <file.xlsx|file.csv> [--dry-run]
 *   [--level "<sheet>=<1..6|7-9|skip>"]… [--group "<sheet>=<value>"]…`
 * Reads a vocabulary workbook (one sheet per HSK level), prints a report per sheet, then merges it
 * into `words` with the service-role key from .env.local (see planVocabMerge). Always try --dry-run first.
 */
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { applyVocabMerge, loadMergeExisting } from "../lib/db/vocab-import";
import { hskLabel, type HskLevel, isHskLevel } from "../lib/hsk/levels";
import {
  SKIP_REASON_LABEL,
  VOCAB_FIELD_LABEL,
  type RawSheet,
  type SheetReport,
  type VocabField,
  type VocabParseOptions,
  csvToSheet,
  parseVocabSheets,
  readXlsxSheets,
} from "../lib/import/xlsx-vocab";
import { FILE_TAG, OUTSIDE_HSK_TAG, planVocabMerge } from "../lib/import/vocab-merge";
import { normalizeSupabaseUrl } from "../lib/supabase/env";

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function parseArgs(argv: string[]) {
  const files: string[] = [];
  const levels: NonNullable<VocabParseOptions["levels"]> = {};
  const groups: NonNullable<VocabParseOptions["groups"]> = {};
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") dryRun = true;
    else if (a === "--level") {
      const spec = argv[++i] ?? "";
      const eq = spec.lastIndexOf("=");
      const sheet = spec.slice(0, eq);
      const level = spec.slice(eq + 1);
      if (eq < 1 || !(level === "skip" || isHskLevel(level))) fail(`Bad --level "${spec}" (use "<sheet>=4" or "<sheet>=skip").`);
      levels[sheet] = level as HskLevel | "skip";
    } else if (a === "--group") {
      const spec = argv[++i] ?? "";
      const eq = spec.indexOf("=");
      if (eq < 1) fail(`Bad --group "${spec}" (use "<sheet>=<value>").`);
      const sheet = spec.slice(0, eq);
      (groups[sheet] ??= []).push(spec.slice(eq + 1));
    } else files.push(a);
  }
  if (files.length !== 1) fail("Usage: pnpm import:vocab <file.xlsx|file.csv> [--dry-run] [--level \"<sheet>=4\"]");
  return { file: files[0], dryRun, levels, groups };
}

function ranges(numbers: number[]) {
  const out: string[] = [];
  for (let i = 0; i < numbers.length; i++) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
    out.push(i === j ? `${numbers[i]}` : `${numbers[i]}–${numbers[j]}`);
    i = j;
  }
  return out.join(", ");
}

const STATUS_TEXT: Record<SheetReport["status"], string> = {
  ok: "",
  no_header: "bỏ qua: không tìm thấy dòng tiêu đề (cần cột Từ vựng + Pinyin/Nghĩa)",
  no_level: "chưa đọc: không đoán được cấp → thêm --level \"<sheet>=4\" (hoặc =skip)",
  skipped: "bỏ qua theo lựa chọn",
};

function printSheet(r: SheetReport) {
  if (r.status !== "ok") {
    console.log(`\n■ ${r.sheet}: ${STATUS_TEXT[r.status]}`);
    return;
  }
  const level =
    r.levelSource === "column"
      ? `cấp theo cột "${r.headers[r.columns.level!]}"`
      : `${hskLabel(r.level!)} (${r.levelSource === "name" ? "từ tên sheet" : "chọn tay"})`;
  console.log(`\n■ ${r.sheet}: ${r.rows} từ · ${level} · tiêu đề ở dòng ${r.headerRow}`);
  const cols = (Object.keys(VOCAB_FIELD_LABEL) as VocabField[])
    .map((f) => (r.columns[f] === undefined ? null : `${VOCAB_FIELD_LABEL[f]} ← "${r.headers[r.columns[f]!]}"`))
    .filter(Boolean);
  console.log(`  Cột: ${cols.join(" · ")}`);
  const missing = (["pinyin", "meaning_vi", "gloss_en", "han_viet", "pos"] as VocabField[]).filter(
    (f) => r.columns[f] === undefined,
  );
  if (missing.length) console.log(`  Không có cột: ${missing.map((f) => VOCAB_FIELD_LABEL[f]).join(", ")}`);
  if (r.levelSource === "column") {
    console.log(
      `  Theo cấp: ${Object.entries(r.levelCounts)
        .map(([l, n]) => `${hskLabel(l as HskLevel)} ${n}`)
        .join(" · ")}`,
    );
  }
  console.log(
    `  STT: ${r.sttMissing.length ? `thiếu ${ranges(r.sttMissing)}` : "liên tục"}${
      r.sttDuplicate.length ? ` · trùng ${ranges([...new Set(r.sttDuplicate)].sort((a, b) => a - b))}` : ""
    }`,
  );
  const groupEntries = Object.entries(r.groupCounts);
  if (groupEntries.length) {
    console.log(`  ${VOCAB_FIELD_LABEL.group}: ${groupEntries.map(([g, n]) => `"${g}" ${n}`).join(" · ")}`);
    if (r.filtered) console.log(`  Không nạp (khác phân loại đã chọn): ${r.filtered} dòng`);
  }
  if (r.repeated.length)
    console.log(`  Từ lặp lại trong sheet (gộp nghĩa): ${r.repeated.length} — ${r.repeated.slice(0, 8).join(" ")}`);
  if (r.blank) console.log(`  Dòng trống: ${r.blank}`);
  if (r.cleaned.watermark) console.log(`  Đã xoá chữ ký từ điển dính trong ô: ${r.cleaned.watermark}`);
  if (r.cleaned.badPos) console.log(`  Ô "Loại từ" chứa nghĩa (bỏ qua ô đó): ${r.cleaned.badPos}`);
  if (r.skipped.length) {
    console.log(`  Dòng bỏ qua: ${r.skipped.length}`);
    for (const s of r.skipped.slice(0, 8)) console.log(`    dòng ${s.row}: ${SKIP_REASON_LABEL[s.reason]} — ${s.text}`);
    if (r.skipped.length > 8) console.log(`    … và ${r.skipped.length - 8} dòng nữa`);
  }
}

async function loadSheets(file: string): Promise<RawSheet[]> {
  const ext = extname(file).toLowerCase();
  if (ext === ".xlsx") return readXlsxSheets(readFileSync(file));
  if (ext === ".csv" || ext === ".tsv" || ext === ".txt") return [csvToSheet(basename(file, ext), readFileSync(file, "utf8"))];
  fail(`Unsupported file type "${ext}" (use .xlsx or .csv).`);
}

async function main() {
  const { file, dryRun, levels, groups } = parseArgs(process.argv.slice(2));
  const sheets = await loadSheets(file);
  const result = parseVocabSheets(sheets, { levels, groups });

  console.log(`File: ${basename(file)} · ${sheets.length} sheet`);
  result.sheets.forEach(printSheet);

  const read = result.sheets.reduce((n, r) => n + r.rows, 0);
  console.log(`\nTổng: ${read} dòng đọc được → ${result.rows.length} từ khác nhau.`);
  if (result.duplicates.length) {
    const pairs = new Map<string, number>();
    for (const d of result.duplicates) {
      const key = d.sheets.join(" + ");
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
    console.log(`Trùng giữa các sheet: ${result.duplicates.length} từ (giữ cấp thấp nhất, gộp nghĩa)`);
    for (const [key, n] of [...pairs].sort((a, b) => b[1] - a[1])) console.log(`  ${key}: ${n}`);
    console.log(`  Ví dụ: ${result.duplicates.slice(0, 8).map((d) => d.term).join(" ")}`);
  }

  const pending = result.sheets.filter((r) => r.status === "no_level");
  if (pending.length && !dryRun) fail(`Choose a level for: ${pending.map((r) => r.sheet).join(", ")} (--level).`);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    if (dryRun) {
      console.log("\n(Chưa có SUPABASE_SERVICE_ROLE_KEY trong .env.local: bỏ qua bước so với kho.)\nDry run: chưa ghi gì.");
      return;
    }
    fail("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");
  }
  const sb = createClient(normalizeSupabaseUrl(url), serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const existing = await loadMergeExisting(sb).catch((e: { message?: string }) =>
    fail(`Reading words failed: ${e.message ?? e} (did you run the migrations?)`),
  );
  const plan = planVocabMerge(result.rows, existing);
  const { report } = plan;
  const errors = result.sheets.reduce((n, r) => n + r.skipped.length, 0);
  console.log(`\n── Gộp vào kho (${existing.length} từ hiện có) ──`);
  console.log(`Khớp từ đã có: ${report.matched} (trong danh sách HSK: ${report.matchedHsk})`);
  console.log(`Từ mới (catalog, nhãn "${FILE_TAG}" + "${OUTSIDE_HSK_TAG}"): ${report.inserted}`);
  console.log(`Pinyin khác đề cương: ${report.pinyinDiff.length} (lưu ở extra.pinyin_alt)`);
  for (const d of report.pinyinDiff.slice(0, 12)) console.log(`  ${d.term}: kho "${d.reading}" · file "${d.file}"`);
  if (report.pinyinDiff.length > 12) console.log(`  … và ${report.pinyinDiff.length - 12} từ nữa`);
  const f = report.filled;
  console.log(
    `Điền ô trống: nghĩa ${f.meaning_vi} · tiếng Anh ${f.gloss_en} · Hán Việt ${f.han_viet} · loại từ ${f.pos} · pinyin ${f.reading}`,
  );
  console.log(`Cập nhật: ${plan.updates.length} từ · không đổi: ${report.unchanged} · dòng lỗi: ${errors}`);
  if (plan.inserts.length)
    console.log(`Ví dụ từ mới: ${plan.inserts.slice(0, 12).map((i) => i.term).join(" ")}`);

  if (dryRun) {
    console.log("\nDry run: chưa ghi gì.");
    return;
  }
  const done = await applyVocabMerge(sb, plan, ({ done, total }) => process.stdout.write(`\rĐang ghi ${done}/${total}`));
  if (plan.inserts.length + plan.updates.length) process.stdout.write("\n");
  console.log(`✓ Xong: thêm ${done.inserted}, cập nhật ${done.updated}.`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
