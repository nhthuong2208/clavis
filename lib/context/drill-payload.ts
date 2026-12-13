import { z } from "zod";
import { gradeOutputSchema } from "@/lib/ai/prompts/grade";

const vocabSchema = z.object({ vi: z.string(), zh: z.string(), py: z.string() });

/** Saved drills; older ones have no `vocab` and a single `chunk_to_learn`. */
export const drillPayloadSchema = z.object({
  source: z.string(),
  tag: z.string().optional(),
  items: z.array(
    z.object({ vi: z.string(), target: z.string(), hint: z.string(), vocab: z.array(vocabSchema).default([]) }),
  ),
  answers: z.array(z.string().nullable()),
  grades: z.array(
    z.preprocess(
      (g) =>
        g && typeof g === "object" && "chunk_to_learn" in g && !("chunks_to_learn" in g)
          ? { ...g, chunks_to_learn: [(g as { chunk_to_learn: unknown }).chunk_to_learn] }
          : g,
      gradeOutputSchema.nullable(),
    ),
  ),
});
export type DrillPayload = z.infer<typeof drillPayloadSchema>;
