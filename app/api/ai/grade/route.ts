import { z } from "zod";
import { gradeOutputSchema, gradeSystemPrompt, gradeUserPrompt } from "@/lib/ai/prompts/grade";
import { aiPostHandler } from "@/lib/ai/route";
import { runAI } from "@/lib/ai/router";

export const maxDuration = 300;

const bodySchema = z.object({
  vi: z.string().min(1).max(500),
  target: z.string().min(1).max(60),
  answer: z.string().trim().min(1).max(500),
});

/** POST { vi, target, answer } → score, corrections, natural phrasing (PLAN §4.3b). */
export const POST = aiPostHandler(
  bodySchema,
  async ({ sb, settings, body }) => {
    const { data } = await runAI(sb, {
      task: "grade",
      system: gradeSystemPrompt(settings.level),
      user: gradeUserPrompt(body),
      schema: gradeOutputSchema,
    });
    return { result: { ...data, score: Math.max(0, Math.min(100, Math.round(data.score))) } };
  },
  "Không chấm được",
);
