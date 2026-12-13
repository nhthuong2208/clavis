import { z } from "zod";
import { ENRICH_BATCH_SIZE } from "@/lib/ai/prompts/enrich";
import { AIError } from "@/lib/ai/types";
import { getOwner } from "@/lib/auth/session";
import { enrichWords } from "@/lib/enrich/run";
import { createClient } from "@/lib/supabase/server";

// One batch of 8 words takes well under a minute; leave headroom for a corrective retry.
export const maxDuration = 300;

const bodySchema = z.object({ wordIds: z.array(z.uuid()).min(1).max(ENRICH_BATCH_SIZE) });

const STATUS: Record<AIError["code"], number> = {
  no_key: 400,
  bad_request: 400,
  auth: 502,
  rate_limited: 429,
  bad_output: 502,
  provider_error: 502,
};

/** POST { wordIds } → enriches one batch with the `enrich` task (PLAN §4.1). */
export async function POST(request: Request) {
  if (!(await getOwner())) {
    return Response.json({ error: "Phiên đăng nhập đã hết, hãy đăng nhập lại." }, { status: 401 });
  }
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  }

  try {
    const sb = await createClient();
    return Response.json(await enrichWords(sb, body.data.wordIds));
  } catch (e) {
    if (e instanceof AIError) {
      return Response.json({ error: e.message, code: e.code }, { status: STATUS[e.code] });
    }
    console.error("enrich failed", e);
    const message = e instanceof Error ? e.message : "Lỗi không xác định";
    return Response.json({ error: `Không bổ sung được: ${message}` }, { status: 500 });
  }
}
