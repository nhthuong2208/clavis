import { z } from "zod";
import { HSK_LEVELS, type HskLevel } from "./levels";

/** Settings key `hsk`: triage positions and roadmap priorities (not part of the Settings form). */
export const HSK_STATE_KEY = "hsk";

/** Most recent "Không biết" words kept at the front of the roadmap. */
export const MAX_PRIORITY = 500;

export const hskStateSchema = z.object({
  /** Last `hsk_order` handled in triage, per level (resume point). */
  triage: z.partialRecord(z.enum(HSK_LEVELS), z.number().int()).default({}),
  /** Word ids marked "Không biết" in triage: picked first by the roadmap (PLAN §10.5). */
  priority: z.array(z.string()).default([]),
});
export type HskState = z.infer<typeof hskStateSchema>;

export function parseHskState(value: unknown): HskState {
  const parsed = hskStateSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : { triage: {}, priority: [] };
}

export function withTriagePosition(state: HskState, level: HskLevel, order: number): HskState {
  return { ...state, triage: { ...state.triage, [level]: order } };
}

/** Adds (or removes) a word at the front of the roadmap priority list. */
export function withPriority(state: HskState, wordId: string, on: boolean): HskState {
  const rest = state.priority.filter((id) => id !== wordId);
  return { ...state, priority: on ? [wordId, ...rest].slice(0, MAX_PRIORITY) : rest };
}

/**
 * PLAN §10.6 order: priority words first (in the order they were marked, oldest first), then
 * catalog words by official number — lower levels left over first, up to the current level.
 */
export function orderRoadmap<T extends { id: string; hsk_order: number | null }>(
  candidates: T[],
  priority: string[],
): T[] {
  const rank = new Map([...priority].reverse().map((id, i) => [id, i]));
  return [...candidates].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined || rb !== undefined) return (ra ?? Infinity) - (rb ?? Infinity);
    return (a.hsk_order ?? Infinity) - (b.hsk_order ?? Infinity);
  });
}
