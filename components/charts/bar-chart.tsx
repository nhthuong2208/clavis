"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type Bar = {
  /** Short label under the bar (e.g. "T2" or "13"). */
  label: string;
  value: number;
  /** Full description for the tooltip and the screen-reader table. */
  description: string;
};

/**
 * Single-series bar chart (one hue, no legend): thin bars with 4px rounded tops on a
 * shared baseline, 2px gaps, recessive axis. Value labels only on the highlighted bar
 * and the maximum; hover / focus shows a tooltip; a visually hidden table mirrors the data.
 */
export function BarChart({
  bars,
  highlight,
  unit,
  caption,
  heightClass = "h-32",
}: {
  bars: Bar[];
  /** Index of the bar to emphasise (e.g. today). */
  highlight?: number;
  unit: string;
  caption: string;
  heightClass?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const maxIndex = bars.findIndex((b) => b.value === max && max > 0);
  const shown = active ?? null;

  return (
    <figure className="space-y-2">
      <div className="relative">
        {shown !== null && (
          <div
            role="tooltip"
            className="bg-popover text-popover-foreground pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
            style={{ left: `${((shown + 0.5) / bars.length) * 100}%` }}
          >
            {bars[shown].description}
          </div>
        )}
        <div className={cn("flex items-end gap-[2px] border-b", heightClass)} onMouseLeave={() => setActive(null)}>
          {bars.map((b, i) => {
            const labelled = b.value > 0 && (i === highlight || i === maxIndex);
            return (
              <div
                key={i}
                tabIndex={0}
                aria-label={b.description}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none"
              >
                {labelled && (
                  <span className="text-muted-foreground mb-0.5 text-[10px] leading-none tabular-nums">{b.value}</span>
                )}
                <div
                  className={cn(
                    "w-full max-w-6 rounded-t-[4px] transition-opacity",
                    b.value > 0 ? "bg-primary" : "bg-muted",
                    highlight !== undefined && i !== highlight && b.value > 0 && "opacity-60",
                    "group-hover:opacity-100 group-focus-visible:ring-ring group-focus-visible:opacity-100 group-focus-visible:ring-2",
                  )}
                  style={{ height: b.value > 0 ? `${Math.max(3, (b.value / max) * 100)}%` : "2px" }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex gap-[2px]" aria-hidden>
        {bars.map((b, i) => (
          <span
            key={i}
            className={cn(
              "text-muted-foreground flex-1 text-center text-[10px] leading-none",
              i === highlight && "text-foreground font-medium",
            )}
          >
            {b.label}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">{caption}</figcaption>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {bars.map((b, i) => (
            <tr key={i}>
              <th scope="row">{b.description}</th>
              <td>
                {b.value} {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
