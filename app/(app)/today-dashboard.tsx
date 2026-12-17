"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon, FlameIcon, MapIcon, PenLineIcon, Volume2Icon } from "lucide-react";
import { toast } from "sonner";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { BarChart } from "@/components/charts/bar-chart";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { loadDashboard, type Dashboard } from "@/lib/db/stats";
import { errorMessage } from "@/lib/errors";
import { hskLabel } from "@/lib/hsk/levels";
import { loadStudySettings } from "@/lib/settings";
import { speak } from "@/lib/speech";
import { cn } from "@/lib/utils";

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const longDate = (d: Date) => d.toLocaleDateString("vi-VN", { weekday: "short", day: "numeric", month: "numeric" });

/** PLAN §4.4 — the Today page. */
export function TodayDashboard() {
  const sb = useSupabase();
  const { version } = useEnrichQueue();
  const [data, setData] = useState<Dashboard | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await loadDashboard(sb, await loadStudySettings(sb));
        if (!cancelled) setData(d);
      } catch (e) {
        toast.error(`Không tải được số liệu: ${errorMessage(e)}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sb, version]);

  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  const { counts, status, streak, daily, forecast, recent, wordOfDay, hsk, write } = data;
  const total = counts.due + counts.fresh;
  const inProgress = status.learning + status.remembering;

  return (
    <div className="space-y-6">
      <section className="space-y-5 rounded-2xl border p-5 md:p-6">
        <div className="grid grid-cols-2 gap-3 text-center">
          <div>
            <p className="text-4xl font-semibold tabular-nums">{counts.due}</p>
            <p className="text-muted-foreground text-xs">Thẻ cần ôn</p>
          </div>
          <div>
            <p className="text-4xl font-semibold tabular-nums">{counts.fresh}</p>
            <p className="text-muted-foreground text-xs">Từ mới hôm nay</p>
          </div>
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
      </section>

      {write && (
        <Link
          href="/write"
          className="hover:bg-muted/40 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors"
        >
          <PenLineIcon className="text-muted-foreground size-4 shrink-0" />
          <span className="tabular-nums">
            <span className="font-medium">Luyện chữ</span>:{" "}
            {write.due + write.fresh > 0
              ? `${write.due} thẻ cần ôn · ${write.fresh} từ mới`
              : `xong hôm nay (${write.done} lượt)`}
          </span>
          <ChevronRightIcon className="text-muted-foreground ml-auto size-4 shrink-0" />
        </Link>
      )}

      {hsk && (
        <Link
          href={`/hsk/${hsk.level}`}
          className="hover:bg-muted/40 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors"
        >
          <MapIcon className="text-muted-foreground size-4 shrink-0" />
          <span className="tabular-nums">
            <span className="font-medium">{hskLabel(hsk.level)}</span>: {hsk.started.toLocaleString("vi-VN")}/
            {hsk.total.toLocaleString("vi-VN")} từ ({hsk.total ? Math.round((hsk.started / hsk.total) * 100) : 0}%)
          </span>
          <span className="bg-muted ml-auto hidden h-1.5 w-24 overflow-hidden rounded-full sm:block" aria-hidden>
            <span className="bg-primary block h-full" style={{ width: `${hsk.total ? (hsk.started / hsk.total) * 100 : 0}%` }} />
          </span>
          <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" />
        </Link>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Chỉ số">
        <Tile label="Tổng số từ" value={counts.totalWords} />
        <Tile label="Đã thuộc" value={status.mastered} />
        <Tile label="Đang học" value={inProgress} hint={status.remembering > 0 ? `${status.remembering} đang nhớ` : undefined} />
        <Tile
          label="Chuỗi ngày"
          value={streak.streak}
          icon={<FlameIcon className={cn("size-5", streak.streak > 0 ? "text-primary" : "text-muted-foreground")} />}
          hint={streak.streak > 0 && !streak.reviewedToday ? "Ôn hôm nay để giữ chuỗi" : undefined}
        />
      </section>

      {wordOfDay && (
        <section className="space-y-2 rounded-2xl border p-5">
          <h2 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Từ của ngày</h2>
          <button type="button" onClick={() => speak(wordOfDay.word.term)} className="flex items-baseline gap-3 text-left">
            <span lang="zh" className="font-han text-4xl">
              {wordOfDay.word.term}
            </span>
            <span className="text-primary">{wordOfDay.word.reading}</span>
            <Volume2Icon className="text-muted-foreground size-4 self-center" />
          </button>
          <p>
            {wordOfDay.word.meaning_vi}
            {typeof wordOfDay.word.extra?.han_viet === "string" && (
              <span className="text-muted-foreground"> · {wordOfDay.word.extra.han_viet}</span>
            )}
          </p>
          {(() => {
            const ex = wordOfDay.contexts.find((c) => c.kind === "example");
            return ex ? (
              <button type="button" onClick={() => speak(ex.text)} className="block text-left text-sm">
                <span lang="zh" className="font-han text-base">
                  {ex.text}
                </span>
                {ex.translation_vi && <span className="text-muted-foreground block">{ex.translation_vi}</span>}
              </button>
            ) : null;
          })()}
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="space-y-3 rounded-2xl border p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Lượt ôn 14 ngày qua</h2>
            <span className="text-muted-foreground text-xs tabular-nums">
              {daily.reduce((n, d) => n + d.count, 0)} lượt
            </span>
          </div>
          <BarChart
            caption="Số lượt ôn mỗi ngày trong 14 ngày qua"
            unit="lượt ôn"
            highlight={daily.length - 1}
            bars={daily.map((d, i) => ({
              label: i === daily.length - 1 ? "Nay" : String(d.date.getDate()),
              value: d.count,
              description: `${longDate(d.date)}: ${d.count} lượt ôn`,
            }))}
          />
        </section>
        <section className="space-y-3 rounded-2xl border p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Dự báo 7 ngày tới</h2>
            <span className="text-muted-foreground text-xs tabular-nums">
              {forecast.reduce((n, d) => n + d.count, 0)} thẻ
            </span>
          </div>
          <BarChart
            caption="Số thẻ đến hạn mỗi ngày trong 7 ngày tới (chưa tính từ mới)"
            unit="thẻ đến hạn"
            highlight={0}
            bars={forecast.map((d, i) => ({
              label: i === 0 ? "Nay" : WEEKDAY[d.date.getDay()],
              value: d.count,
              description: `${i === 0 ? "Hôm nay (gồm thẻ quá hạn)" : longDate(d.date)}: ${d.count} thẻ`,
            }))}
          />
          <p className="text-muted-foreground text-xs">Chưa tính từ mới mỗi ngày.</p>
        </section>
      </div>

      {recent.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Từ mới nạp gần đây</h2>
            <Link href="/library" className="text-primary text-sm">
              Kho từ →
            </Link>
          </div>
          <ul className="divide-y rounded-xl border">
            {recent.map((w) => (
              <li key={w.id} className="flex items-center gap-3 px-3 py-2">
                <span lang="zh" className="font-han min-w-14 text-xl">
                  {w.term}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="text-muted-foreground block text-xs">{w.reading}</span>
                  <span className="block truncate text-sm">{w.meaning_vi || "—"}</span>
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {new Date(w.created_at).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Tile({ label, value, hint, icon }: { label: string; value: number; hint?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="flex items-center gap-1.5 text-2xl font-semibold tabular-nums">
        {icon}
        {value}
      </p>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}
