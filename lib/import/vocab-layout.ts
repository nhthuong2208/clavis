import { z } from "zod";
import { VOCAB_FIELDS, headerKey, type ColumnMap } from "./xlsx-vocab";

/**
 * PLAN §11.2: "App nhớ cách ghép cột cho lần sau". A layout is remembered per header row
 * (same headers → same mapping), together with the groups picked for that layout.
 */
export const VOCAB_LAYOUT_KEY = "vocab_import";
export const MAX_LAYOUTS = 30;

const layoutSchema = z.object({
  columns: z.partialRecord(z.enum(VOCAB_FIELDS), z.number().int().min(0)),
  groups: z.array(z.string()).optional(),
  usedAt: z.string(),
});
export type VocabLayout = z.infer<typeof layoutSchema>;

export const vocabLayoutsSchema = z.object({ layouts: z.record(z.string(), layoutSchema) });
export type VocabLayouts = z.infer<typeof vocabLayoutsSchema>;

export function parseVocabLayouts(value: unknown): VocabLayouts {
  const parsed = vocabLayoutsSchema.safeParse(value);
  return parsed.success ? parsed.data : { layouts: {} };
}

/** Identifies a header row regardless of case, accents or notes in brackets. */
export function layoutSignature(headers: string[]) {
  return headers.map(headerKey).join("|").replace(/\|+$/, "");
}

/** Records the mappings used in an import; keeps the most recent `MAX_LAYOUTS`. */
export function rememberLayouts(
  state: VocabLayouts,
  used: { headers: string[]; columns: ColumnMap; groups?: string[] }[],
  now = new Date(),
): VocabLayouts {
  const layouts = { ...state.layouts };
  for (const u of used) {
    const sig = layoutSignature(u.headers);
    if (!sig) continue;
    layouts[sig] = { columns: u.columns, ...(u.groups ? { groups: u.groups } : {}), usedAt: now.toISOString() };
  }
  const kept = Object.entries(layouts)
    .sort((a, b) => b[1].usedAt.localeCompare(a[1].usedAt))
    .slice(0, MAX_LAYOUTS);
  return { layouts: Object.fromEntries(kept) };
}
