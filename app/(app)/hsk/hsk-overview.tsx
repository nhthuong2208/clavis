"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { toast } from "sonner";
import { BUCKETS, LevelBar, LevelLegend, startedPercent } from "@/components/hsk/level-bar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { loadHskProgress, type LevelProgress } from "@/lib/db/hsk";
import { errorMessage } from "@/lib/errors";
import { HSK_LEVEL_SIZE, groupLabel, hskLabel, isHskLevel } from "@/lib/hsk/levels";
import { loadStudySettings, NEW_WORD_SOURCE_LABEL, type StudySettings } from "@/lib/settings";

export function HskOverview() {
  const sb = useSupabase();
  const [data, setData] = useState<{ levels: LevelProgress[]; settings: StudySettings } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadHskProgress(sb), loadStudySettings(sb)])
      .then(([levels, settings]) => !cancelled && setData({ levels, settings }))
      .catch((e) => toast.error(`Không tải được lộ trình: ${errorMessage(e)}`));
    return () => {
      cancelled = true;
    };
  }, [sb]);

  if (!data) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  const { levels, settings } = data;
  if (levels.every((l) => l.total === 0 && l.ignored === 0)) {
    return (
      <div className="text-muted-foreground space-y-2 rounded-xl border border-dashed p-8 text-center text-sm">
        <p>Chưa có danh sách HSK trong kho.</p>
        <p>
          Chạy migration <code>20261216000000_hsk_catalog.sql</code> rồi <code>pnpm seed:hsk</code> (xem README).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">
        Cấp đang học: <span className="text-foreground font-medium">{hskLabel(settings.hskLevel)}</span> · Từ mới:{" "}
        {NEW_WORD_SOURCE_LABEL[settings.newWordSource].toLowerCase()}.{" "}
        <Link href="/settings" className="text-primary underline-offset-4 hover:underline">
          Đổi trong Cài đặt
        </Link>
      </p>
      <ul className="space-y-3">
        {levels.map((p) => (
          <li key={p.level}>
            <Link
              href={`/hsk/${p.level}`}
              className="hover:bg-muted/40 block space-y-3 rounded-xl border p-4 transition-colors"
            >
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">{groupLabel(p.level)}</h2>
                {p.level === settings.hskLevel && <Badge>Đang học</Badge>}
                <span className="text-muted-foreground ml-auto text-sm tabular-nums">
                  {startedPercent(p)}% · {(p.total - p.counts.catalog).toLocaleString("vi-VN")}/
                  {p.total.toLocaleString("vi-VN")} từ
                </span>
                <ChevronRightIcon className="text-muted-foreground size-4" />
              </div>
              <LevelBar progress={p} />
              <LevelLegend progress={p} />
              {isHskLevel(p.level)
                ? (p.ignored > 0 || p.total + p.ignored !== HSK_LEVEL_SIZE[p.level]) && (
                    <p className="text-muted-foreground text-xs">
                      {p.ignored > 0 && `${p.ignored.toLocaleString("vi-VN")} từ bỏ qua không tính. `}
                      Đề cương có {HSK_LEVEL_SIZE[p.level].toLocaleString("vi-VN")} mục; từ đa âm chỉ tính ở cấp thấp
                      nhất.
                    </p>
                  )
                : (
                    <p className="text-muted-foreground text-xs">
                      Từ nạp từ file từ vựng nhưng không có trong đề cương HSK 2025 (nhãn “ngoài HSK 2025”).
                      {p.ignored > 0 && ` ${p.ignored.toLocaleString("vi-VN")} từ bỏ qua không tính.`}
                    </p>
                  )}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        {BUCKETS.map((b) => b.label).join(" · ")}: “Đã thuộc” là từ có độ bền trí nhớ ≥ 21 ngày ở cả thẻ Nhận diện và Nhớ
        lại.
      </p>
    </div>
  );
}
