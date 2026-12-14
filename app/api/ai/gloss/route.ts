import { z } from "zod";
import { GLOSS_BATCH_SIZE, glossOutputSchema, glossSystemPrompt, glossUserPrompt } from "@/lib/ai/prompts/gloss";
import { aiPostHandler } from "@/lib/ai/route";
import { runAI } from "@/lib/ai/router";
import { glossPatches } from "@/lib/gloss/apply";

export const maxDuration = 300;

const bodySchema = z.object({ wordIds: z.array(z.uuid()).min(1).max(GLOSS_BATCH_SIZE) });

/** POST { wordIds ≤ 50 } → fills empty meaning_vi + extra.han_viet with the cheap `gloss` task (PLAN §10.7). */
export const POST = aiPostHandler(
  bodySchema,
  async ({ sb, body }) => {
    const { data, error } = await sb
      .from("words")
      .select("id, term, reading, pos, meaning_vi, extra")
      .in("id", body.wordIds);
    if (error) throw error;
    const words = (data ?? []).filter((w) => !w.meaning_vi?.trim() || !String(w.extra?.han_viet ?? "").trim());
    if (words.length === 0) return { filled: 0, missing: [] };
    const { data: output } = await runAI(sb, {
      task: "gloss",
      system: glossSystemPrompt(),
      user: glossUserPrompt(words),
      schema: glossOutputSchema,
      maxTokens: 6000,
    });
    const { patches, missing } = glossPatches(words, output);
    for (const p of patches) {
      const { error: e } = await sb.from("words").update(p.patch).eq("id", p.id);
      if (e) throw e;
    }
    return { filled: patches.length, missing };
  },
  "Không dịch được nghĩa",
);
