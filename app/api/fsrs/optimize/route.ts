import { computeParameters, FSRSBindingItem, FSRSBindingReview } from "@open-spaced-repetition/binding";
import { getOwner } from "@/lib/auth/session";
import { fetchAllRows } from "@/lib/db/words";
import { saveFsrsParams } from "@/lib/settings";
import { buildTrainingItems, MIN_TRAINING_REVIEWS, validWeights, type LogRow } from "@/lib/srs/optimize";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;

/**
 * POST → optimises FSRS-7 parameters from the owner's review history with the official
 * fsrs-rs optimizer (@open-spaced-repetition/binding) and stores them (settings key `fsrs`).
 */
export async function POST() {
  if (!(await getOwner())) {
    return Response.json({ error: "Phiên đăng nhập đã hết, hãy đăng nhập lại." }, { status: 401 });
  }
  try {
    const sb = await createClient();
    const logs = await fetchAllRows<LogRow>((from, to) =>
      sb.from("review_logs").select("card_id, rating, reviewed_at, state").order("id").range(from, to),
    );
    const items = buildTrainingItems(logs);
    if (items.length < MIN_TRAINING_REVIEWS) {
      return Response.json(
        {
          error: `Cần ít nhất ${MIN_TRAINING_REVIEWS} lượt ôn lặp lại để tối ưu (hiện có ${items.length}). Hãy ôn thêm một thời gian rồi thử lại.`,
        },
        { status: 400 },
      );
    }
    const trainSet = items.map((h) => new FSRSBindingItem(h.map((r) => new FSRSBindingReview(r.rating, r.deltaT))));
    const weights = await computeParameters(trainSet, { enableShortTerm: true });
    if (!validWeights(weights)) {
      return Response.json({ error: "Bộ tối ưu trả về tham số không hợp lệ." }, { status: 500 });
    }
    const trainedAt = new Date().toISOString();
    await saveFsrsParams(sb, { fsrsWeights: weights, fsrsTrainedAt: trainedAt, fsrsTrainedReviews: items.length });
    return Response.json({ ok: true, reviews: items.length, parameters: weights.length, trainedAt });
  } catch (e) {
    console.error("fsrs optimize failed", e);
    return Response.json(
      { error: `Tối ưu thất bại: ${e instanceof Error ? e.message : "lỗi không xác định"}` },
      { status: 500 },
    );
  }
}
