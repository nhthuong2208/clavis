"use client";

import { CheckCircle2Icon, CircleDashedIcon, Loader2Icon, RotateCwIcon, XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExtractJob } from "./extract-jobs";

/** Per image / page progress for an extraction run. */
export function ExtractProgress({
  jobs,
  settled,
  onRetry,
  onCancel,
  onContinue,
  onBack,
}: {
  jobs: ExtractJob[];
  settled: boolean;
  onRetry: (id?: number) => void;
  onCancel: () => void;
  onContinue: () => void;
  onBack: () => void;
}) {
  const done = jobs.filter((j) => j.status === "done");
  const failed = jobs.filter((j) => j.status === "error");
  const words = done.reduce((n, j) => n + (j.result?.entries.length ?? 0), 0);
  const percent = Math.round(((done.length + failed.length) / Math.max(1, jobs.length)) * 100);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <p>
            {settled ? "Đã đọc xong" : "AI đang đọc"} {done.length + failed.length}/{jobs.length} · tìm thấy{" "}
            <strong>{words}</strong> từ
          </p>
          {!settled && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Dừng
            </Button>
          )}
        </div>
        <div className="bg-muted h-2 overflow-hidden rounded-full">
          <div className="bg-primary h-full transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <ul className="divide-y rounded-xl border text-sm">
        {jobs.map((job) => (
          <li key={job.id} className="flex min-h-11 items-center gap-2 px-3 py-2">
            {job.status === "waiting" && <CircleDashedIcon className="text-muted-foreground size-4 shrink-0" />}
            {job.status === "running" && <Loader2Icon className="text-primary size-4 shrink-0 animate-spin" />}
            {job.status === "done" && <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" />}
            {job.status === "error" && <XCircleIcon className="size-4 shrink-0 text-red-600" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{job.label}</span>
              {job.status === "error" && <span className="block text-xs text-red-700 dark:text-red-300">{job.error}</span>}
            </span>
            {job.status === "done" && (
              <span className="text-muted-foreground shrink-0 text-xs">{job.result?.entries.length ?? 0} từ</span>
            )}
            {job.status === "error" && settled && (
              <Button variant="ghost" size="icon-sm" onClick={() => onRetry(job.id)} aria-label="Thử lại">
                <RotateCwIcon />
              </Button>
            )}
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="outline" onClick={onBack} disabled={!settled}>
          Quay lại
        </Button>
        {settled && failed.length > 0 && (
          <Button variant="outline" onClick={() => onRetry()}>
            <RotateCwIcon /> Thử lại {failed.length} mục lỗi
          </Button>
        )}
        <Button onClick={onContinue} disabled={!settled || words === 0} className="sm:ml-auto">
          Duyệt {words} từ
        </Button>
      </div>
    </div>
  );
}
