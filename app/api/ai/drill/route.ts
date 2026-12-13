import { z } from "zod";
import { drillOutputSchema, drillSystemPrompt, drillUserPrompt, DRILL_SIZE } from "@/lib/ai/prompts/drill";
import { aiPostHandler } from "@/lib/ai/route";
import { runAI } from "@/lib/ai/router";

export const maxDuration = 300;

const bodySchema = z.object({
  targets: z
    .array(
      z.object({
        term: z.string().min(1).max(20),
        meaning: z.string().max(200).nullable(),
        chunks: z.array(z.object({ zh: z.string().max(40), vi: z.string().max(200).nullable() })).max(6),
      }),
    )
    .min(1)
    .max(8),
});

/** POST { targets } → 5 Vietnamese sentences to translate (PLAN §4.3b). */
export const POST = aiPostHandler(
  bodySchema,
  async ({ sb, settings, body }) => {
    const { data } = await runAI(sb, {
      task: "drill",
      system: drillSystemPrompt(settings.level),
      user: drillUserPrompt(body.targets),
      schema: drillOutputSchema,
    });
    return { items: data.items.filter((i) => i.vi.trim() && i.target.trim()).slice(0, DRILL_SIZE) };
  },
  "Không tạo được câu luyện",
);
