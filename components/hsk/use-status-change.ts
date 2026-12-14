"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { useSupabase } from "@/hooks/use-supabase";
import type { WordListStatus } from "@/lib/db/types";
import { changeWordStatus, LIST_STATUS_LABEL, undoStatusChange, type StatusUndo } from "@/lib/db/word-status";
import { errorMessage } from "@/lib/errors";
import { loadStudySettings } from "@/lib/settings";
import { Scheduler } from "@/lib/srs/scheduler";

/**
 * PLAN §10.7: AI enrichment starts right away only for small changes (a few words from triage or
 * the library). Bigger batches (a whole level) are enriched when the words show up in a review.
 */
export const ENRICH_NOW_LIMIT = 40;

/**
 * Changes word statuses (PLAN §10.4) with a toast offering "Hoàn tác".
 * `onChanged` runs after the change and after an undo.
 */
export function useStatusChange(onChanged?: () => void | Promise<void>) {
  const sb = useSupabase();
  const { enqueue } = useEnrichQueue();
  const [busy, setBusy] = useState(false);

  const undo = useCallback(
    async (record: StatusUndo) => {
      try {
        await undoStatusChange(sb, record);
        toast.success("Đã hoàn tác.");
        await onChanged?.();
      } catch (e) {
        toast.error(`Không hoàn tác được: ${errorMessage(e)}`);
      }
    },
    [sb, onChanged],
  );

  const change = useCallback(
    async (wordIds: string[], target: WordListStatus, opts: { quiet?: boolean } = {}) => {
      if (wordIds.length === 0) return null;
      setBusy(true);
      try {
        const settings = await loadStudySettings(sb);
        const scheduler = await Scheduler.create(settings.retention, settings.fsrsWeights);
        const result = await changeWordStatus(sb, scheduler, wordIds, target);
        if (settings.autoEnrich && result.needEnrich.length > 0 && result.needEnrich.length <= ENRICH_NOW_LIMIT) {
          enqueue(result.needEnrich);
        }
        if (!opts.quiet) {
          toast.success(
            result.changed === 0
              ? "Không có từ nào cần đổi."
              : `Đã chuyển ${result.changed.toLocaleString("vi-VN")} từ sang “${LIST_STATUS_LABEL[target]}”.`,
            result.changed > 0
              ? { duration: 15_000, action: { label: "Hoàn tác", onClick: () => void undo(result.undo) } }
              : undefined,
          );
        }
        await onChanged?.();
        return result;
      } catch (e) {
        toast.error(`Không đổi được trạng thái: ${errorMessage(e)}`);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [sb, enqueue, onChanged, undo],
  );

  return { change, undo, busy };
}
