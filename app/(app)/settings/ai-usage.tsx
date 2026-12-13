"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { fetchAllRows } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { summarizeUsage, type UsageRow } from "@/lib/ai/pricing";

type Row = UsageRow & { created_at: string };
type Summary = ReturnType<typeof summarizeUsage>;
type Report = { thisMonth: Summary; lastMonth: Summary; monthName: string };

const usd = (n: number) => `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;
const tokens = (n: number) => new Intl.NumberFormat("vi-VN", { notation: "compact" }).format(n);

/** Monthly AI cost estimate from `ai_usage` (PLAN §2.3). */
export function AiUsage() {
  const sb = useSupabase();
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
    fetchAllRows<Row>((from, to) =>
      sb
        .from("ai_usage")
        .select("model, provider, input_tokens, output_tokens, created_at")
        .gte("created_at", since)
        .order("id")
        .range(from, to),
    )
      .catch((e): Row[] => {
        toast.error(`Không tải được thống kê AI: ${errorMessage(e)}`);
        return [];
      })
      .then((rows) => {
        // Dates are computed here (not during render) so the page shell can be prerendered.
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        setReport({
          thisMonth: summarizeUsage(rows.filter((r) => new Date(r.created_at).getTime() >= monthStart)),
          lastMonth: summarizeUsage(rows.filter((r) => new Date(r.created_at).getTime() < monthStart)),
          monthName: now.toLocaleDateString("vi-VN", { month: "long", year: "numeric" }),
        });
      });
  }, [sb]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Chi phí AI</CardTitle>
        <CardDescription>Ước tính theo giá niêm yết của provider; số thực tế xem trên trang billing của họ.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!report ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Stat label={report.monthName} value={usd(report.thisMonth.totalUsd)} unknown={report.thisMonth.hasUnknown} />
              <Stat label="Tháng trước" value={usd(report.lastMonth.totalUsd)} unknown={report.lastMonth.hasUnknown} />
            </div>
            {report.thisMonth.byModel.length === 0 ? (
              <p className="text-muted-foreground text-sm">Tháng này chưa có lượt gọi AI nào.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-md text-sm">
                  <thead className="text-muted-foreground text-left text-xs">
                    <tr>
                      <th className="py-1 pr-2 font-medium">Model</th>
                      <th className="py-1 pr-2 text-right font-medium">Lượt</th>
                      <th className="py-1 pr-2 text-right font-medium">Token vào</th>
                      <th className="py-1 pr-2 text-right font-medium">Token ra</th>
                      <th className="py-1 text-right font-medium">Ước tính</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.thisMonth.byModel.map((m) => (
                      <tr key={m.model}>
                        <td className="py-1.5 pr-2 font-mono text-xs">{m.model}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{m.calls}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{tokens(m.inputTokens)}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{tokens(m.outputTokens)}</td>
                        <td className="py-1.5 text-right tabular-nums">{m.costUsd === null ? "?" : usd(m.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, unknown }: { label: string; value: string; unknown: boolean }) {
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <p className="text-muted-foreground text-xs capitalize">{label}</p>
      <p className="text-xl font-semibold tabular-nums">
        {value}
        {unknown && <span className="text-muted-foreground ml-1 text-xs font-normal">+ model chưa rõ giá</span>}
      </p>
    </div>
  );
}
