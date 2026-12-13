"use client";

import { useEffect, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { loadStorageUsage, type StorageUsage } from "@/lib/db/sources";
import { errorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";

/** Supabase Free plan limits (PLAN §9). */
const DB_LIMIT_MB = 500;
const STORAGE_LIMIT_MB = 1024;
const WARN_RATIO = 0.8;

const MB = 1024 * 1024;

export function StorageUsageCard() {
  const sb = useSupabase();
  const [usage, setUsage] = useState<StorageUsage | null | "error">(null);

  useEffect(() => {
    loadStorageUsage(sb)
      .then((u) => setUsage(u ?? "error"))
      .catch((e) => {
        // Most likely the storage_usage migration has not been run yet.
        console.error(e);
        toast.error(`Không đọc được dung lượng: ${errorMessage(e)}`);
        setUsage("error");
      });
  }, [sb]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dung lượng</CardTitle>
        <CardDescription>So với giới hạn gói Free của Supabase.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {usage === null ? (
          <Skeleton className="h-20 w-full" />
        ) : usage === "error" ? (
          <p className="text-muted-foreground text-sm">
            Chưa đọc được dung lượng. Hãy chạy migration <code>20261214000000_storage_usage.sql</code> trong Supabase
            SQL Editor.
          </p>
        ) : (
          <>
            <Meter label="Database" usedMb={usage.dbBytes / MB} limitMb={DB_LIMIT_MB} />
            <Meter label="Storage (ảnh nguồn)" usedMb={usage.storageBytes / MB} limitMb={STORAGE_LIMIT_MB} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Meter({ label, usedMb, limitMb }: { label: string; usedMb: number; limitMb: number }) {
  const ratio = usedMb / limitMb;
  const warn = ratio >= WARN_RATIO;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums">
          {usedMb < 10 ? usedMb.toFixed(1) : Math.round(usedMb)} / {limitMb} MB
        </span>
      </div>
      <div
        className="bg-muted h-2 overflow-hidden rounded-full"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limitMb}
        aria-valuenow={Math.round(usedMb)}
      >
        <div
          className={cn("h-full", warn ? "bg-destructive" : "bg-primary")}
          style={{ width: `${Math.min(100, Math.max(1, ratio * 100))}%` }}
        />
      </div>
      {warn && (
        <p className="text-destructive flex items-center gap-1.5 text-xs">
          <TriangleAlertIcon className="size-3.5" />
          Đã dùng hơn {Math.round(WARN_RATIO * 100)}%. Cân nhắc tắt lưu ảnh nguồn hoặc nâng gói Supabase.
        </p>
      )}
    </div>
  );
}
