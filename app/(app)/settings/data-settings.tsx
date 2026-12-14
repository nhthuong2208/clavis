"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DatabaseBackupIcon, DownloadIcon, FileJsonIcon, FileSpreadsheetIcon, Loader2Icon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSupabase } from "@/hooks/use-supabase";
import { backupNowAction } from "@/lib/backup/actions";
import { toAnkiCsv } from "@/lib/backup/anki-csv";
import { backupCounts, backupFileName, backupFileSchema, exportAll, type BackupFile } from "@/lib/backup/format";
import { restoreBackup } from "@/lib/backup/restore";
import type { Word, WordContext } from "@/lib/db/types";
import { fetchAllRows, fetchAllWords } from "@/lib/db/words";
import { isActiveStatus } from "@/lib/srs/status-change";
import { downloadBlob, readJsonFile } from "@/lib/download";
import { errorMessage } from "@/lib/errors";

const BUCKET = "backups";

type BackupObject = { name: string; size: number | null };

const formatSize = (bytes: number | null) =>
  bytes === null ? "" : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** "clavis-2026-12-13T09-30-00Z.json.gz" → local date/time. */
function backupDate(name: string) {
  const m = name.match(/clavis-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z/);
  if (!m) return name;
  return new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" });
}

const TABLE_LABEL: Partial<Record<keyof BackupFile["tables"], string>> = {
  words: "từ",
  cards: "thẻ",
  review_logs: "lượt ôn",
  contexts: "cụm/ví dụ",
  notes: "bài ngữ cảnh",
};

/** PLAN §9.2 + Phase 6: backups, JSON export/import, CSV for Anki. */
export function DataSettings() {
  const sb = useSupabase();
  const [backups, setBackups] = useState<BackupObject[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<{ file: BackupFile; source: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadBackups = useCallback(async () => {
    const { data, error } = await sb.storage
      .from(BUCKET)
      .list("", { limit: 100, sortBy: { column: "name", order: "desc" } });
    if (error) {
      setBackups([]);
      return;
    }
    setBackups(
      (data ?? [])
        .filter((o) => o.name.endsWith(".json.gz"))
        .map((o) => ({ name: o.name, size: (o.metadata as { size?: number } | null)?.size ?? null })),
    );
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void loadBackups();
  }, [loadBackups]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const backupNow = () =>
    run("backup", async () => {
      const res = await backupNowAction();
      if (!res.ok) throw new Error(res.error);
      toast.success(`Đã backup (${formatSize(res.bytes)}).`);
      await loadBackups();
    });

  const downloadBackup = (name: string) =>
    run(`dl:${name}`, async () => {
      const { data, error } = await sb.storage.from(BUCKET).download(name);
      if (error || !data) throw new Error(error?.message ?? "Không tải được file.");
      downloadBlob(data, name);
    });

  const exportJson = () =>
    run("json", async () => {
      const file = await exportAll(sb);
      downloadBlob(new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }), backupFileName(new Date(), "json"));
    });

  const exportCsv = () =>
    run("csv", async () => {
      const [words, contexts] = await Promise.all([
        fetchAllWords(sb),
        fetchAllRows<WordContext>((f, to) => sb.from("contexts").select("*").order("id").range(f, to)),
      ]);
      // Only words being studied; the untouched HSK catalog is not exported (PLAN §10.4).
      const studied = (words as Word[]).filter((w) => isActiveStatus(w.status));
      const csv = toAnkiCsv(studied, contexts);
      downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `clavis-anki-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success(`Đã xuất ${studied.length} từ. Trong Anki: File → Import, chọn file này.`);
    });

  async function prepareRestore(blob: Blob, source: string) {
    await run("read", async () => {
      const parsed = backupFileSchema.safeParse(await readJsonFile(blob));
      if (!parsed.success) throw new Error("File không phải bản sao lưu CLAVIS hợp lệ.");
      setPending({ file: parsed.data as BackupFile, source });
    });
  }

  const restoreFromBackup = (name: string) =>
    run(`rs:${name}`, async () => {
      const { data, error } = await sb.storage.from(BUCKET).download(name);
      if (error || !data) throw new Error(error?.message ?? "Không tải được file.");
      setBusy(null);
      await prepareRestore(data, backupDate(name));
    });

  const confirmRestore = () => {
    if (!pending) return;
    const { file } = pending;
    setPending(null);
    void run("restore", async () => {
      const toastId = toast.loading("Đang khôi phục…");
      try {
        const res = await restoreBackup(sb, file, (step) => toast.loading(`Đang khôi phục: ${step}`, { id: toastId }));
        toast.success(`Đã khôi phục ${res.words} từ, ${res.cards} thẻ, ${res.reviewLogs} lượt ôn mới. Tải lại trang để thấy dữ liệu.`, {
          id: toastId,
        });
      } catch (e) {
        toast.dismiss(toastId);
        throw e;
      }
    });
  };

  const counts = pending ? backupCounts(pending.file) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sao lưu & dữ liệu</CardTitle>
        <CardDescription>
          Gói Free của Supabase không tự sao lưu. App tự backup mỗi tuần (giữ 8 bản gần nhất); thỉnh thoảng hãy tải một
          bản về máy hoặc Google Drive, phòng khi mất cả project.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Bản backup tự động</h3>
            <Button size="sm" onClick={backupNow} disabled={!!busy}>
              {busy === "backup" ? <Loader2Icon className="animate-spin" /> : <DatabaseBackupIcon />}
              Backup ngay
            </Button>
          </div>
          {backups === null ? (
            <p className="text-muted-foreground text-sm">Đang tải…</p>
          ) : backups.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Chưa có bản nào. Bấm “Backup ngay”, hoặc chờ lần chạy tự động (2 giờ sáng Chủ nhật). Nếu báo lỗi, hãy chạy
              migration <code>20261215000000_backups_bucket.sql</code>.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {backups.map((b) => (
                <li key={b.name} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <span className="flex-1">
                    {backupDate(b.name)} <span className="text-muted-foreground text-xs">{formatSize(b.size)}</span>
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => downloadBackup(b.name)} disabled={!!busy}>
                    {busy === `dl:${b.name}` ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
                    Tải về
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => restoreFromBackup(b.name)} disabled={!!busy}>
                    Khôi phục
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Xuất / nhập</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportJson} disabled={!!busy}>
              {busy === "json" ? <Loader2Icon className="animate-spin" /> : <FileJsonIcon />}
              Xuất JSON
            </Button>
            <Button variant="outline" onClick={exportCsv} disabled={!!busy}>
              {busy === "csv" ? <Loader2Icon className="animate-spin" /> : <FileSpreadsheetIcon />}
              Xuất CSV cho Anki
            </Button>
            <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={!!busy}>
              {busy === "read" || busy === "restore" ? <Loader2Icon className="animate-spin" /> : <UploadIcon />}
              Nhập JSON
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,.gz,application/json,application/gzip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void prepareRestore(file, file.name);
                e.target.value = "";
              }}
            />
          </div>
          <p className="text-muted-foreground text-xs">
            Nhập JSON nhận file “Xuất JSON” hoặc file backup (.json.gz). Dữ liệu được gộp vào kho hiện tại: từ trùng chữ
            Hán được gộp, tiến độ thẻ lấy theo file, lịch sử ôn không bị nhân đôi.
          </p>
        </section>
      </CardContent>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Khôi phục dữ liệu?</AlertDialogTitle>
            <AlertDialogDescription>
              Từ {pending?.source}
              {pending && ` (sao lưu lúc ${new Date(pending.file.exported_at).toLocaleString("vi-VN")})`}:{" "}
              {counts &&
                Object.entries(TABLE_LABEL)
                  .map(([k, label]) => `${counts[k as keyof typeof counts]} ${label}`)
                  .join(", ")}
              . Tiến độ ôn của các thẻ có trong file sẽ được đặt theo file.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRestore}>Khôi phục</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
