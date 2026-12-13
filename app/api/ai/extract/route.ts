import { z } from "zod";
import { EXTRACT_MODES, EXTRACT_TEXT_BATCH, extractOutputSchema, extractSystemPrompt, extractUserPrompt } from "@/lib/ai/prompts/extract";
import { aiErrorResponse } from "@/lib/ai/http";
import { runAI } from "@/lib/ai/router";
import { getOwner } from "@/lib/auth/session";
import { normalizeExtracted } from "@/lib/import/extracted";
import { mergeDuplicates } from "@/lib/import/parse-text";
import { loadStudySettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;

// Vercel caps request bodies at ~4.5 MB; the client compresses images well below this.
const MAX_BASE64 = 4_000_000;

const bodySchema = z
  .object({
    mode: z.enum(EXTRACT_MODES),
    label: z.string().max(80).optional(),
    text: z.string().min(1).max(EXTRACT_TEXT_BATCH + 500).optional(),
    image: z
      .object({
        mediaType: z.enum(["image/jpeg", "image/png"]),
        base64: z.string().min(1).max(MAX_BASE64).regex(/^[A-Za-z0-9+/=]+$/),
      })
      .optional(),
  })
  .refine((b) => !!b.text !== !!b.image, "Gửi đúng một trong text hoặc image");

/** POST { mode, text | image, label? } → vocabulary found by the `extract` task (PLAN §4.1). */
export async function POST(request: Request) {
  if (!(await getOwner())) {
    return Response.json({ error: "Phiên đăng nhập đã hết, hãy đăng nhập lại." }, { status: 401 });
  }
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "Yêu cầu không hợp lệ (ảnh quá lớn hoặc thiếu nội dung)." }, { status: 400 });
  }
  const { mode, label, text, image } = body.data;

  try {
    const sb = await createClient();
    const settings = await loadStudySettings(sb);
    const { data } = await runAI(sb, {
      task: "extract",
      system: extractSystemPrompt(settings.level, mode),
      user: extractUserPrompt({ text, label }),
      images: image ? [image] : undefined,
      schema: extractOutputSchema,
      maxTokens: 16000,
    });
    return Response.json({ entries: mergeDuplicates(normalizeExtracted(data.words)).entries });
  } catch (e) {
    return aiErrorResponse(e, "Không trích xuất được");
  }
}
