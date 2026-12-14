# HSK 3.0 vocabulary (2025 syllabus)

- **File:** `hsk30-2025.csv` (UTF-8, unchanged copy of the upstream file)
- **Upstream:** https://github.com/ofou/hsk — `词汇.csv`, commit `14d4612ed99766f1385bd49730aabf8a96dc145f` (2026-11-01)
- **Downloaded:** 2026-12-13
- **SHA-256:** `72cdd4ab308c20b6405d0dd6843ac8afa895439801ad3433b1538400d5186aa7`
- **License:** MIT, Copyright (c) 2021 Shawky (the upstream repository's LICENSE). The word list itself comes from
  《HSK考试大纲》(中外语言交流合作中心, 11/2025, effective 7/2026).

## Columns

| Column | Meaning | Used as |
|---|---|---|
| `No.` | official number 1–11000 | `words.hsk_order` |
| `级别` | level; `一级（四级）` = level 1, with extra senses tested at level 4 | `words.hsk_level` (first level) |
| `词语` | word; a trailing digit (`本1`, `本2`) marks homographs | `words.term` (digit stripped) |
| `拼音` | pinyin; `shéi/shuí` lists alternative readings | `words.reading` (first), others in `extra.variants` |
| `词性` | part of speech (may be empty) | `words.pos` |

## Checked

11000 rows; 1-300 HSK1 (300), 301-500 HSK2 (200), 501-1000 HSK3 (500), 1001-2000 HSK4 (1000),
2001-3600 HSK5 (1600), 3601-5400 HSK6 (1800), 5401-11000 HSK7-9 (5600). 99 terms appear in more than one row
(polyphones such as 得/长/行, homographs such as 本1/本2), so the seed creates 10 896 `words` rows: one per term,
lowest level and number, other readings in `extra.readings`, every row kept in `extra.hsk_entries`.
These numbers are asserted in `lib/hsk/parse.test.ts`.

Seed with `pnpm seed:hsk` (see README). The app never downloads this list at runtime.
