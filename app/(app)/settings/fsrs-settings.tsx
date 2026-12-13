"use client";

import { useEffect, useState } from "react";
import { Loader2Icon, SlidersHorizontalIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSupabase } from "@/hooks/use-supabase";
import { callAI } from "@/lib/ai/client";
import { errorMessage } from "@/lib/errors";
import { loadStudySettings, saveFsrsParams, type FsrsParams } from "@/lib/settings";
import { MIN_TRAINING_REVIEWS } from "@/lib/srs/optimize";

/** Phase 6: optimise FSRS parameters from review_logs. */
export function FsrsSettings() {
  const sb = useSupabase();
  const [params, setParams] = useState<FsrsParams | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadStudySettings(sb)
      .then((s) => setParams({ fsrsWeights: s.fsrsWeights, fsrsTrainedAt: s.fsrsTrainedAt, fsrsTrainedReviews: s.fsrsTrainedReviews }))
      .catch((e) => toast.error(errorMessage(e)));
  }, [sb]);

  async function optimize() {
    setBusy(true);
    try {
      const res = await callAI<{ reviews: number; trainedAt: string }>("/api/fsrs/optimize", {});
      const s = await loadStudySettings(sb);
      setParams({ fsrsWeights: s.fsrsWeights, fsrsTrainedAt: s.fsrsTrainedAt, fsrsTrainedReviews: s.fsrsTrainedReviews });
      toast.success(`Đã tối ưu từ ${res.reviews} lượt ôn. Áp dụng từ lượt ôn tiếp theo.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    try {
      const empty = { fsrsWeights: null, fsrsTrainedAt: null, fsrsTrainedReviews: null };
      await saveFsrsParams(sb, empty);
      setParams(empty);
      toast.success("Đã quay về tham số mặc định.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const custom = !!params?.fsrsWeights;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tham số FSRS</CardTitle>
        <CardDescription>
          Tối ưu lịch ôn theo trí nhớ của riêng bạn, dựa trên lịch sử ôn (bộ tối ưu chính thức fsrs-rs). Cần ít nhất{" "}
          {MIN_TRAINING_REVIEWS} lượt ôn lặp lại; nên tối ưu lại mỗi vài tháng.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          {params === null
            ? "Đang tải…"
            : custom
              ? `Đang dùng tham số riêng · tối ưu lúc ${new Date(params.fsrsTrainedAt ?? "").toLocaleString("vi-VN")} từ ${params.fsrsTrainedReviews} lượt ôn.`
              : "Đang dùng tham số mặc định của FSRS-7."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={optimize} disabled={busy || params === null}>
            {busy ? <Loader2Icon className="animate-spin" /> : <SlidersHorizontalIcon />}
            Tối ưu từ lịch sử ôn
          </Button>
          {custom && (
            <Button variant="ghost" onClick={reset} disabled={busy}>
              Dùng tham số mặc định
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
