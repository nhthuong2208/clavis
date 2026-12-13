import { z } from "zod";
import { loadKnownWords } from "@/lib/ai/known-words";
import { dialogOutputSchema, dialogSystemPrompt, dialogUserPrompt } from "@/lib/ai/prompts/dialog";
import { aiPostHandler } from "@/lib/ai/route";
import { runAI } from "@/lib/ai/router";

export const maxDuration = 300;

const bodySchema = z.object({ topic: z.string().trim().min(2).max(200) });

/** POST { topic } → situational dialogue built mostly from known words (PLAN §4.3c). */
export const POST = aiPostHandler(
  bodySchema,
  async ({ sb, settings, body }) => {
    const knownWords = await loadKnownWords(sb);
    const { data } = await runAI(sb, {
      task: "dialog",
      system: dialogSystemPrompt(settings.level),
      user: dialogUserPrompt(body.topic, knownWords),
      schema: dialogOutputSchema,
    });
    return { result: data, topic: body.topic };
  },
  "Không viết được hội thoại",
);
