import { z } from "zod";
import { ACTIVE_STATUSES } from "@/lib/srs/status-change";
import {
  compareOutputSchema,
  compareSystemPrompt,
  compareUserPrompt,
  suggestOutputSchema,
  suggestSystemPrompt,
  suggestUserPrompt,
} from "@/lib/ai/prompts/compare";
import { aiPostHandler } from "@/lib/ai/route";
import { runAI } from "@/lib/ai/router";
import { AIError } from "@/lib/ai/types";
import { compareWordsError, parseCompareWords } from "@/lib/context/compare-input";

export const maxDuration = 300;

/** Library words sent for "Gợi ý từ kho của tôi". */
const SUGGEST_POOL = 300;

const bodySchema = z.union([
  z.object({ words: z.array(z.string().max(20)).min(1).max(8) }),
  z.object({ suggest: z.literal(true) }),
]);

/** POST { words } → comparison lesson · POST { suggest: true } → confusable groups from the library. */
export const POST = aiPostHandler(
  bodySchema,
  async ({ sb, settings, body }) => {
    if ("suggest" in body) {
      const { data, error } = await sb
        .from("words")
        .select("term, meaning_vi")
        .in("status", ACTIVE_STATUSES)
        .limit(3000);
      if (error) throw error;
      const pool = (data ?? []).map((w) => ({ term: w.term as string, meaning: w.meaning_vi as string | null }));
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      if (pool.length < 4) throw new AIError("Kho cần ít nhất 4 từ để AI gợi ý nhóm dễ nhầm.", "bad_request");
      const { data: result } = await runAI(sb, {
        task: "compare",
        system: suggestSystemPrompt(settings.level),
        user: suggestUserPrompt(pool.slice(0, SUGGEST_POOL)),
        schema: suggestOutputSchema,
      });
      const groups = result.groups
        .map((g) => ({ words: parseCompareWords(g.words).slice(0, 4), reason: g.reason }))
        .filter((g) => g.words.length >= 2);
      return { groups };
    }

    const words = parseCompareWords(body.words);
    const problem = compareWordsError(words);
    if (problem) throw new AIError(problem, "bad_request");
    const { data } = await runAI(sb, {
      task: "compare",
      system: compareSystemPrompt(settings.level),
      user: compareUserPrompt(words),
      schema: compareOutputSchema,
    });
    return { result: { ...data, quiz: data.quiz.filter((q) => q.options.includes(q.answer)) }, words };
  },
  "Không phân biệt được",
);
