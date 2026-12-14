/** HSK 3.0 levels (2025 syllabus, PLAN §10.1). `hsk_level` stores these values. */
export const HSK_LEVELS = ["1", "2", "3", "4", "5", "6", "7-9"] as const;
export type HskLevel = (typeof HSK_LEVELS)[number];

/** Official number of entries per level. */
export const HSK_LEVEL_SIZE: Record<HskLevel, number> = {
  "1": 300,
  "2": 200,
  "3": 500,
  "4": 1000,
  "5": 1600,
  "6": 1800,
  "7-9": 5600,
};

export const HSK_TOTAL = 11000;

/** Last official number (`hsk_order`) of each level: 300, 500, 1000, 2000, 3600, 5400, 11000. */
export const HSK_LAST_ORDER = HSK_LEVELS.reduce(
  (acc, level, i) => ({ ...acc, [level]: (i === 0 ? 0 : acc[HSK_LEVELS[i - 1]]) + HSK_LEVEL_SIZE[level] }),
  {} as Record<HskLevel, number>,
);

export function isHskLevel(value: unknown): value is HskLevel {
  return typeof value === "string" && (HSK_LEVELS as readonly string[]).includes(value);
}

/** "HSK4", "HSK7–9". */
export function hskLabel(level: HskLevel) {
  return `HSK${level.replace("-", "–")}`;
}

/** Value for the free-text `words.level` column ("HSK4", "HSK7-9"). */
export function levelColumn(level: HskLevel) {
  return `HSK${level}`;
}

export function compareLevels(a: HskLevel, b: HskLevel) {
  return HSK_LEVELS.indexOf(a) - HSK_LEVELS.indexOf(b);
}

/** Levels up to and including `level`. */
export function levelsUpTo(level: HskLevel): HskLevel[] {
  return HSK_LEVELS.slice(0, HSK_LEVELS.indexOf(level) + 1);
}
