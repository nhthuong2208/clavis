import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export const RETENTION_OPTIONS = [0.85, 0.9, 0.95] as const;

export const studySettingsSchema = z.object({
  /** Learner level, used in every AI prompt (Phase 3+). */
  level: z.string().trim().min(1).max(60),
  newPerDay: z.number().int().min(0).max(200),
  maxReviewsPerDay: z.number().int().min(1).max(2000),
  retention: z.union([z.literal(0.85), z.literal(0.9), z.literal(0.95)]),
});

export type StudySettings = z.infer<typeof studySettingsSchema>;

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  level: "HSK4 – nửa đầu",
  newPerDay: 15,
  maxReviewsPerDay: 200,
  retention: 0.9,
};

const KEY = "study";

/** Reads settings, falling back to defaults for missing/invalid fields. */
export async function loadStudySettings(sb: SupabaseClient): Promise<StudySettings> {
  const { data, error } = await sb.from("settings").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  const merged = { ...DEFAULT_STUDY_SETTINGS, ...(data?.value ?? {}) };
  const parsed = studySettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_STUDY_SETTINGS;
}

export async function saveStudySettings(sb: SupabaseClient, settings: StudySettings) {
  const value = studySettingsSchema.parse(settings);
  const { error } = await sb.from("settings").upsert({ key: KEY, value });
  if (error) throw error;
}
