import { z } from "zod";
import { DEFAULT_DRILL_COUNT, MAX_DRILL_COUNT, drillOutputSchema, drillSystemPrompt, drillUserPrompt } from "@/lib/ai/prompts/drill";
import { aiPostHandler } from "@/lib/ai/route";
import { runAI } from "@/lib/ai/router";

export const maxDuration = 300;

const bodySchema = z.object({
  count: z.number().int().min(1).max(MAX_DRILL_COUNT).default(DEFAULT_DRILL_COUNT),
  targets: z
    .array(
      z.object({
        term: z.string().min(1).max(20),
        meaning: z.string().max(200).nullable(),
        chunks: z.array(z.object({ zh: z.string().max(40), vi: z.string().max(200).nullable() })).max(6),
      }),
    )
    .min(1)
    .max(MAX_DRILL_COUNT),
});

/** POST { targets, count } → `count` Vietnamese sentences to translate (PLAN §4.3b). */
export const POST = aiPostHandler(
  bodySchema,
  async ({ sb, settings, body }) => {
    const { data } = await runAI(sb, {
      task: "drill",
      system: drillSystemPrompt(settings.level, body.count),
      user: drillUserPrompt(body.targets),
      schema: drillOutputSchema,
    });
    return { items: data.items.filter((i) => i.vi.trim() && i.target.trim()).slice(0, body.count) };
  },
  "Không tạo được câu luyện",
);
