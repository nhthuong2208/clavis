import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { CardType } from "@/lib/db/types";
import type { ContextCardType } from "@/lib/srs/context-cards";
import { HSK_LEVELS } from "@/lib/hsk/levels";

export const RETENTION_OPTIONS = [0.85, 0.9, 0.95] as const;

/** PLAN §10.6: where daily new words come from. */
export const NEW_WORD_SOURCES = ["imported", "imported_then_hsk", "hsk"] as const;
export type NewWordSource = (typeof NEW_WORD_SOURCES)[number];
export const NEW_WORD_SOURCE_LABEL: Record<NewWordSource, string> = {
  imported: "Chỉ từ tự nạp",
  imported_then_hsk: "Từ tự nạp trước, hết thì theo lộ trình HSK",
  hsk: "Chỉ theo lộ trình HSK",
};

/** PLAN §11.5: order of new words in Luyện chữ. */
export const WRITE_SOURCES = ["hsk", "file"] as const;
export type WriteSource = (typeof WRITE_SOURCES)[number];
export const WRITE_SOURCE_LABEL: Record<WriteSource, string> = {
  hsk: "Theo thứ tự HSK 2025",
  file: "Theo STT trong file Excel",
};

export const studySettingsSchema = z.object({
  /** Learner level, used in every AI prompt (Phase 3+). */
  level: z.string().trim().min(1).max(60),
  newPerDay: z.number().int().min(0).max(200),
  maxReviewsPerDay: z.number().int().min(1).max(2000),
  retention: z.union([z.literal(0.85), z.literal(0.9), z.literal(0.95)]),
  /** Card types 3–4 (PLAN §4.2); recognize/recall are always on. */
  enableCloze: z.boolean(),
  enableChunk: z.boolean(),
  /** Card type 5 (PLAN §4.2): hear the word, recall it. Off by default. */
  enableListen: z.boolean(),
  /** Speak the term automatically when a recognize card is shown. */
  autoSpeak: z.boolean(),
  /** Queue AI enrichment for new words right after an import. */
  autoEnrich: z.boolean(),
  /** FSRS-7 parameters optimised from review_logs (Phase 6); null = ts-fsrs defaults. */
  fsrsWeights: z.array(z.number()).nullable(),
  fsrsTrainedAt: z.string().nullable(),
  fsrsTrainedReviews: z.number().int().nullable(),
  /** PLAN §10.6: new-word source and the HSK level being studied. */
  newWordSource: z.enum(NEW_WORD_SOURCES),
  hskLevel: z.enum(HSK_LEVELS),
  /** PLAN §9.3: store compressed images of imported photos / PDF pages, or nothing. */
  keepSourceFiles: z.enum(["compressed", "none"]),
  /** PLAN §11.5: Luyện chữ (write cards) — new words and reviews per day, start level, order, pinyin hint. */
  writeNewPerDay: z.number().int().min(0).max(100),
  writeMaxReviews: z.number().int().min(1).max(1000),
  writeStartLevel: z.enum(HSK_LEVELS),
  writeSource: z.enum(WRITE_SOURCES),
  writeShowPinyin: z.boolean(),
});

export type StudySettings = z.infer<typeof studySettingsSchema>;

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  level: "HSK4 – nửa đầu",
  newPerDay: 15,
  maxReviewsPerDay: 200,
  retention: 0.9,
  enableCloze: true,
  enableChunk: true,
  enableListen: false,
  autoSpeak: false,
  autoEnrich: true,
  keepSourceFiles: "compressed",
  newWordSource: "imported_then_hsk",
  hskLevel: "4",
  writeNewPerDay: 10,
  writeMaxReviews: 100,
  writeStartLevel: "1",
  writeSource: "hsk",
  writeShowPinyin: true,
  fsrsWeights: null,
  fsrsTrainedAt: null,
  fsrsTrainedReviews: null,
};

export function enabledContextCardTypes(settings: StudySettings): ContextCardType[] {
  return [
    ...(settings.enableCloze ? (["cloze"] as const) : []),
    ...(settings.enableChunk ? (["chunk"] as const) : []),
    ...(settings.enableListen ? (["listen"] as const) : []),
  ];
}

/** Card types shown in review sessions. */
export function enabledCardTypes(settings: StudySettings): CardType[] {
  return ["recognize", "recall", ...enabledContextCardTypes(settings)];
}

const KEY = "study";
/** FSRS parameters live under their own key so saving the Settings form never overwrites them. */
export const FSRS_KEY = "fsrs";

const FSRS_FIELDS = ["fsrsWeights", "fsrsTrainedAt", "fsrsTrainedReviews"] as const;

export type FsrsParams = Pick<StudySettings, (typeof FSRS_FIELDS)[number]>;

/** Reads settings (+ FSRS parameters), falling back to defaults for missing/invalid fields. */
export async function loadStudySettings(sb: SupabaseClient): Promise<StudySettings> {
  const { data, error } = await sb.from("settings").select("key, value").in("key", [KEY, FSRS_KEY]);
  if (error) throw error;
  const study = data?.find((r) => r.key === KEY)?.value ?? {};
  const fsrs = data?.find((r) => r.key === FSRS_KEY)?.value ?? {};
  const fsrsOnly = Object.fromEntries(FSRS_FIELDS.filter((f) => f in fsrs).map((f) => [f, fsrs[f]]));
  const merged = { ...DEFAULT_STUDY_SETTINGS, ...study, ...fsrsOnly };
  const parsed = studySettingsSchema.safeParse(merged);
  if (parsed.success) return parsed.data;
  // Keep valid study fields even if the FSRS part is broken.
  const withoutFsrs = studySettingsSchema.safeParse({ ...DEFAULT_STUDY_SETTINGS, ...study, fsrsWeights: null, fsrsTrainedAt: null, fsrsTrainedReviews: null });
  return withoutFsrs.success ? withoutFsrs.data : DEFAULT_STUDY_SETTINGS;
}

/** Saves the Settings form (FSRS parameters are not part of it; see saveFsrsParams). */
export async function saveStudySettings(sb: SupabaseClient, settings: StudySettings) {
  const value: Record<string, unknown> = { ...studySettingsSchema.parse(settings) };
  for (const f of FSRS_FIELDS) delete value[f];
  const { error } = await sb.from("settings").upsert({ key: KEY, value });
  if (error) throw error;
}

export async function saveFsrsParams(sb: SupabaseClient, params: FsrsParams) {
  const { error } = await sb.from("settings").upsert({ key: FSRS_KEY, value: params });
  if (error) throw error;
}
