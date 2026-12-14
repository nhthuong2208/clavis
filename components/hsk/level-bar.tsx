import type { LevelBucket, LevelProgress } from "@/lib/db/hsk";
import { cn } from "@/lib/utils";

/** Stacked-bar segments, most advanced first: one hue, darker = further along (PLAN §10.8). */
export const BUCKETS: { key: LevelBucket; label: string; className: string }[] = [
  { key: "mastered", label: "Đã thuộc", className: "bg-primary" },
  { key: "learning", label: "Đang học", className: "bg-primary/60" },
  { key: "known", label: "Đã biết", className: "bg-primary/30" },
  { key: "catalog", label: "Chưa học", className: "bg-muted-foreground/15" },
];

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
const fmt = (n: number) => n.toLocaleString("vi-VN");

/** Share of the level that is no longer "chưa học". */
export function startedPercent(p: LevelProgress) {
  return pct(p.total - p.counts.catalog, p.total);
}

export function LevelBar({ progress, className }: { progress: LevelProgress; className?: string }) {
  const { total, counts } = progress;
  const parts = BUCKETS.filter((b) => counts[b.key] > 0);
  return (
    <div
      role="img"
      aria-label={BUCKETS.map((b) => `${b.label} ${fmt(counts[b.key])}`).join(", ") + ` / ${fmt(total)} từ`}
      className={cn("bg-muted flex h-3 w-full gap-0.5 overflow-hidden rounded-full", className)}
    >
      {total > 0 &&
        parts.map((b) => (
          <div
            key={b.key}
            className={cn("h-full first:rounded-l-full last:rounded-r-full", b.className)}
            style={{ width: `${(counts[b.key] / total) * 100}%`, minWidth: 3 }}
            title={`${b.label}: ${fmt(counts[b.key])} (${pct(counts[b.key], total)}%)`}
          />
        ))}
    </div>
  );
}

export function LevelLegend({ progress }: { progress: LevelProgress }) {
  const { total, counts } = progress;
  return (
    <ul className="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
      {BUCKETS.map((b) => (
        <li key={b.key} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 shrink-0 rounded-sm", b.className)} />
          <span>{b.label}</span>
          <span className="text-foreground ml-auto tabular-nums sm:ml-0">
            {fmt(counts[b.key])} · {pct(counts[b.key], total)}%
          </span>
        </li>
      ))}
    </ul>
  );
}
