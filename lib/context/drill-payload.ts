import { z } from "zod";
import { gradeOutputSchema } from "@/lib/ai/prompts/grade";
import { toPinyin } from "@/lib/lang/zh";

const vocabSchema = z.object({ vi: z.string(), zh: z.string(), py: z.string() });

/**
 * Upgrades grades saved by older versions:
 * - `chunk_to_learn` (one chunk) → `chunks_to_learn` (list)
 * - `natural: string[]` + `natural_py` (first sentence only) → `natural: { zh, py }[]`,
 *   filling missing pinyin offline with pinyin-pro.
 */
export function upgradeSavedGrade(g: unknown): unknown {
  if (!g || typeof g !== "object") return g;
  const grade = { ...(g as Record<string, unknown>) };
  if ("chunk_to_learn" in grade && !("chunks_to_learn" in grade)) {
    grade.chunks_to_learn = [grade.chunk_to_learn];
    delete grade.chunk_to_learn;
  }
  if (Array.isArray(grade.natural) && grade.natural.some((n) => typeof n === "string")) {
    const firstPy = typeof grade.natural_py === "string" ? grade.natural_py : "";
    grade.natural = grade.natural.map((n, i) =>
      typeof n === "string" ? { zh: n, py: (i === 0 && firstPy) || toPinyin(n) } : n,
    );
  }
  delete grade.natural_py;
  return grade;
}

/** Saved drills (older ones are upgraded on read; see upgradeSavedGrade). */
export const drillPayloadSchema = z.object({
  source: z.string(),
  tag: z.string().optional(),
  items: z.array(
    z.object({ vi: z.string(), target: z.string(), hint: z.string(), vocab: z.array(vocabSchema).default([]) }),
  ),
  answers: z.array(z.string().nullable()),
  grades: z.array(z.preprocess(upgradeSavedGrade, gradeOutputSchema.nullable())),
});
export type DrillPayload = z.infer<typeof drillPayloadSchema>;
