"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { loadTodayCounts } from "@/lib/db/review";
import { errorMessage } from "@/lib/errors";
import { loadStudySettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

type Counts = Awaited<ReturnType<typeof loadTodayCounts>>;

export function TodaySummary() {
  const sb = useSupabase();
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setCounts(await loadTodayCounts(sb, await loadStudySettings(sb)));
      } catch (e) {
        toast.error(`Không tải được số liệu: ${errorMessage(e)}`);
      }
    })();
  }, [sb]);

  if (!counts) return <Skeleton className="h-44 w-full rounded-2xl" />;

  const total = counts.due + counts.fresh;
  return (
    <div className="space-y-5 rounded-2xl border p-5 md:p-6">
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat value={counts.due} label="Cần ôn" />
        <Stat value={counts.fresh} label="Từ mới" />
        <Stat value={counts.totalWords} label="Tổng số từ" />
      </div>
      {total > 0 ? (
        <Link href="/review" className={cn(buttonVariants(), "h-12 w-full text-base")}>
          Bắt đầu ôn ({total})
        </Link>
      ) : counts.totalWords === 0 ? (
        <Link href="/import" className={cn(buttonVariants(), "h-12 w-full text-base")}>
          Nạp từ đầu tiên
        </Link>
      ) : (
        <p className="text-muted-foreground text-center text-sm">
          Đã xong phần hôm nay ({counts.reviewsDoneToday} lượt ôn). Hẹn gặp lại ngày mai!
        </p>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <p className="text-3xl font-semibold tabular-nums">{value}</p>
      <p className="text-muted-foreground text-xs">{label}</p>
    </div>
  );
}
