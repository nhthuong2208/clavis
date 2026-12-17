import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  csvToSheet,
  guessColumns,
  levelFromText,
  mergeMeanings,
  parseVocabSheets,
  pinyinKey,
  readXlsxSheets,
  splitMeanings,
} from "./xlsx-vocab";

/** A small workbook with the quirks of PLAN §11.1 / §11.7. */
async function sampleWorkbook() {
  const wb = new ExcelJS.Workbook();

  // Sheet 1: big title (merged) + blank row above the header; a merged group title inside.
  const a = wb.addWorksheet("HSK1");
  a.addRow(["TỪ VỰNG HSK 1"]);
  a.mergeCells("A1:E1");
  a.addRow([]);
  a.addRow(["STT", "Từ vựng", "Pinyin", "Nghĩa", "Tiếng Anh"]);
  a.addRow([1, "爱", "ài", "yêu, thích", "love; like"]);
  a.addRow([2, "八", "bā", "số 8", "eight"]);
  a.addRow(["Chủ đề: gia đình"]);
  a.mergeCells("A6:E6");
  a.addRow([3, "爸爸", "bà ba", "bố", null]);
  a.addRow([]);
  a.addRow([5, "白天", "báitiān", "ban ngày", "day"]); // STT 4 missing

  // Sheet 2: other column names, extra Hán Việt / Loại từ columns, rich text and an empty term.
  const b = wb.addWorksheet("HSK 4");
  b.addRow(["số thứ tự", "Chữ Hán", "Phiên âm", "Hán Việt", "Loại từ", "Nghĩa tiếng Việt", "English"]);
  b.addRow([1, "那时候", "nà shí hou", "na thời hậu", "名", "lúc đó, khi đó", "at that time"]);
  b.addRow([2, { richText: [{ text: "那" }, { text: "样" }] }, "nàyàng", null, "代", "như vậy", "that kind; like that"]);
  b.addRow([3, null, null, null, null, "dòng không có chữ Hán", null]);
  b.addRow([4, "爱", "ài", "ái", "动", "thương, yêu mến", "love"]); // duplicate of HSK1

  // Sheet 3: level only from a column; sheet 4: summary without a header.
  const c = wb.addWorksheet("Từ ngoài");
  c.addRow(["STT", "Từ vựng", "Pinyin", "Nghĩa", "Cấp trong docx", "Phân loại"]);
  c.addRow([1, "北京", "Běijīng", "Bắc Kinh", "HSK1", "Từ mới"]);
  c.addRow([2, "半年", "bànnián", "nửa năm", "HSK2", "Ghép từ"]);
  c.addRow([3, "春节", "Chūnjié", "Tết", "HSK 7-9", "Từ mới"]);
  wb.addWorksheet("Tổng quan").addRow(["Cấp", "Số từ"]);

  // Sheet 5: no level anywhere.
  const e = wb.addWorksheet("Bài 1");
  e.addRow(["Từ vựng", "Nghĩa"]);
  e.addRow(["你好", "xin chào"]);

  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("readXlsxSheets + parseVocabSheets (PLAN §11.2)", () => {
  it("finds headers below titles, maps different column names and reads every sheet", async () => {
    const sheets = await readXlsxSheets(await sampleWorkbook());
    expect(sheets.map((s) => s.name)).toEqual(["HSK1", "HSK 4", "Từ ngoài", "Tổng quan", "Bài 1"]);
    const { rows, sheets: reports, duplicates } = parseVocabSheets(sheets);

    const [hsk1, hsk4, outside, summary, lesson] = reports;
    expect(hsk1).toMatchObject({ status: "ok", level: "1", levelSource: "name", headerRow: 3, rows: 4, blank: 1 });
    expect(hsk1.sttMissing).toEqual([4]);
    expect(hsk1.skipped).toEqual([{ row: 6, reason: "group_title", text: "Chủ đề: gia đình" }]);

    expect(hsk4).toMatchObject({ status: "ok", level: "4", rows: 3 });
    expect(hsk4.columns).toEqual({ stt: 0, term: 1, pinyin: 2, han_viet: 3, pos: 4, meaning_vi: 5, gloss_en: 6 });
    expect(hsk4.skipped.map((s) => s.reason)).toEqual(["no_han"]);

    expect(outside).toMatchObject({ status: "ok", levelSource: "column", rows: 3 });
    expect(outside.levelCounts).toEqual({ "1": 1, "2": 1, "7-9": 1 });
    expect(summary.status).toBe("no_header");
    expect(lesson.status).toBe("no_level");

    // 爱 is in HSK1 and HSK 4: one row, lowest level, meanings merged.
    expect(duplicates).toEqual([{ term: "爱", sheets: ["HSK1", "HSK 4"], kept: "HSK1" }]);
    const ai = rows.find((r) => r.term === "爱")!;
    expect(ai).toMatchObject({ level: "1", meaning_vi: "yêu, thích; thương, yêu mến", sheet: "HSK1", stt: 1 });
    expect(ai.han_viet).toBe("ái");
    expect(rows.find((r) => r.term === "那样")).toMatchObject({ pinyin: "nàyàng", pos: "代", level: "4" });
    expect(rows.find((r) => r.term === "那时候")).toMatchObject({ pinyin: "nà shí hou", han_viet: "na thời hậu" });
    expect(rows.find((r) => r.term === "北京")).toMatchObject({ pinyin: "běijīng", level: "1" });
    expect(rows.find((r) => r.term === "爸爸")!.gloss_en).toBeNull();
    // The row count matches the STT numbers that hold a word.
    expect(rows.filter((r) => r.sheet === "HSK1").map((r) => r.stt)).toEqual([1, 2, 3, 5]);
  });

  it("uses the level and groups chosen by the user", async () => {
    const sheets = await readXlsxSheets(await sampleWorkbook());
    const { rows, sheets: reports } = parseVocabSheets(sheets, {
      levels: { "Bài 1": "2", HSK1: "skip" },
      groups: { "Từ ngoài": ["Từ mới"] },
    });
    expect(reports[0].status).toBe("skipped");
    expect(reports[4]).toMatchObject({ status: "ok", level: "2", levelSource: "manual" });
    expect(reports[2]).toMatchObject({ filtered: 1, groupCounts: { "Từ mới": 2, "Ghép từ": 1 } });
    expect(rows.map((r) => r.term).sort()).toEqual(["你好", "北京", "春节", "爱", "那时候", "那样"].sort());
  });

  it("cleans dictionary watermarks and part-of-speech cells holding a meaning", () => {
    const sheet = csvToSheet(
      "HSK2",
      [
        "STT,Từ vựng,Pinyin,Loại từ,Nghĩa,Tiếng Anh",
        '1,爱,ài,"yêu, thích, ưa",yêu,"love * TỪ ĐIỂN TRUNG - VIỆT HANZII Biên soạn bởi BTV"',
        "2,店,diàn,danh từ,cửa hàng,shop",
      ].join("\n"),
    );
    const { rows, sheets } = parseVocabSheets([sheet]);
    expect(sheets[0].cleaned).toEqual({ watermark: 1, badPos: 1 });
    expect(rows[0]).toMatchObject({ gloss_en: "love", pos: null });
    expect(rows[1].pos).toBe("danh từ");
  });
});

describe("helpers", () => {
  it("detects the level in sheet names", () => {
    expect(levelFromText("HSK1")).toBe("1");
    expect(levelFromText("HSK 4")).toBe("4");
    expect(levelFromText("Cấp 7-9")).toBe("7-9");
    expect(levelFromText("hsk7–9")).toBe("7-9");
    expect(levelFromText("HSK 8")).toBe("7-9");
    expect(levelFromText("Tổng quan")).toBeNull();
    expect(levelFromText("Từ ngoài đề cương (docx)")).toBeNull();
  });
  it("guesses columns regardless of case, accents and notes", () => {
    expect(guessColumns(["STT", "TỪ VỰNG", "pinyin", "Nghĩa (docx)", "Tiếng Anh (docx)", "STT trên web"])).toEqual({
      stt: 0,
      term: 1,
      pinyin: 2,
      meaning_vi: 3,
      gloss_en: 4,
    });
  });
  it("splits and merges meanings without breaking brackets", () => {
    expect(splitMeanings("(đt) ấn, bấm; (giới từ) theo, dựa vào")).toEqual([
      "(đt) ấn",
      "bấm",
      "(giới từ) theo",
      "dựa vào",
    ]);
    expect(mergeMeanings("yêu, thích", "Thích, quý")).toBe("yêu, thích; quý");
    expect(mergeMeanings(null, "a")).toBe("a");
  });
  it("compares pinyin without spaces, hyphens or case", () => {
    expect(pinyinKey("nà shí hou")).toBe(pinyinKey("nàshíhou"));
    expect(pinyinKey("āijiā-āihù")).toBe(pinyinKey("Āijiā āihù"));
    expect(pinyinKey("nà")).not.toBe(pinyinKey("na"));
  });
});
