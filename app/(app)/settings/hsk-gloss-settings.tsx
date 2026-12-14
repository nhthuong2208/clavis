"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LanguagesIcon, Loader2Icon, PauseIcon, PlayIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSupabase } from "@/hooks/use-supabase";
import { AIRequestError, callAI } from "@/lib/ai/client";
import { PROVIDER_LABEL, type RouteConfig } from "@/lib/ai/defaults";
import { GLOSS_BATCH_SIZE } from "@/lib/ai/prompts/gloss";
import { loadAiRouting } from "@/lib/ai/routing";
import { errorMessage } from "@/lib/errors";

type Run = { status: "idle" | "running" | "pausing" | "paused" | "done"; done: number; skipped: number; total: number; error?: string };

const FATAL = new Set(["no_key", "auth"]);
const fmt = (n: number) => n.toLocaleString("vi-VN");

/**
 * PLAN §10.7 — optional one-off: meaning + Hán Việt for the whole HSK list with the cheap
 * `gloss` task, 50 words per call, so the library can be searched in Vietnamese.
 */
export function HskGlossSettings() {
  const sb = useSupabase();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [route, setRoute] = useState<RouteConfig | null>(null);
  const [run, setRun] = useState<Run>({ status: "idle", done: 0, skipped: 0, total: 0 });
  const pauseRequested = useRef(false);
  /** Resume point: words are taken in official order, so skipped words are not asked again this run. */
  const cursor = useRef(0);

  const count = useCallback(async () => {
    const { count: n, error } = await sb
      .from("words")
      .select("id", { count: "exact", head: true })
      .not("hsk_level", "is", null)
      .is("meaning_vi", null);
    if (error) throw error;
    return n ?? 0;
  }, [sb]);

  useEffect(() => {
    Promise.all([count(), loadAiRouting(sb)])
      .then(([n, routing]) => {
        setRemaining(n);
        setRoute(routing.gloss);
      })
      .catch((e) => toast.error(errorMessage(e)));
  }, [sb, count]);

  async function start(resume: boolean) {
    pauseRequested.current = false;
    if (!resume) cursor.current = 0;
    const total = resume ? run.total : (remaining ?? 0);
    setRun((r) => ({ ...(resume ? r : { done: 0, skipped: 0 }), total, status: "running", error: undefined }));
    let failures = 0;
    try {
      for (;;) {
        if (pauseRequested.current) {
          setRun((r) => ({ ...r, status: "paused" }));
          break;
        }
        const { data, error } = await sb
          .from("words")
          .select("id, hsk_order")
          .not("hsk_level", "is", null)
          .is("meaning_vi", null)
          .gt("hsk_order", cursor.current)
          .order("hsk_order")
          .limit(GLOSS_BATCH_SIZE);
        if (error) throw error;
        if (!data || data.length === 0) {
          setRun((r) => ({ ...r, status: "done" }));
          toast.success("Đã dịch nghĩa xong danh sách HSK.");
          break;
        }
        try {
          const res = await callAI<{ filled: number; missing: string[] }>("/api/ai/gloss", { wordIds: data.map((w) => w.id) });
          cursor.current = data.at(-1)!.hsk_order as number;
          failures = 0;
          setRun((r) => ({ ...r, done: r.done + res.filled, skipped: r.skipped + res.missing.length }));
        } catch (e) {
          failures++;
          const fatal = e instanceof AIRequestError && (FATAL.has(e.code ?? "") || e.status === 401);
          if (fatal || failures >= 2) throw e;
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    } catch (e) {
      setRun((r) => ({ ...r, status: "paused", error: errorMessage(e) }));
    } finally {
      setRemaining(await count().catch(() => null));
    }
  }

  const calls = remaining === null ? null : Math.ceil(remaining / GLOSS_BATCH_SIZE);
  const progress = run.total > 0 ? Math.min(100, ((run.done + run.skipped) / run.total) * 100) : 0;
  const active = run.status === "running" || run.status === "pausing";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dịch nghĩa cho toàn bộ danh sách HSK</CardTitle>
        <CardDescription>
          Tuỳ chọn, chạy một lần: AI chỉ điền nghĩa tiếng Việt và Hán Việt còn trống để tìm được từ HSK bằng tiếng Việt
          trong Kho từ. Pinyin, cụm và ví dụ vẫn chỉ được bổ sung khi từ vào học.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {remaining === null ? (
          <p className="text-muted-foreground">Đang đếm…</p>
        ) : remaining === 0 && run.status !== "running" ? (
          <p className="text-muted-foreground">Mọi từ HSK đều đã có nghĩa.</p>
        ) : (
          <p>
            Còn <span className="font-medium">{fmt(remaining)}</span> từ HSK chưa có nghĩa → khoảng{" "}
            <span className="font-medium">{fmt(calls ?? 0)} lượt gọi AI</span> (lô {GLOSS_BATCH_SIZE} từ)
            {route && (
              <>
                {" "}
                với {PROVIDER_LABEL[route.provider]} · <code>{route.model}</code> (đổi ở mục “Dịch nghĩa HSK” trong bảng
                model AI)
              </>
            )}
            .
          </p>
        )}
        {run.status !== "idle" && (
          <div className="space-y-1">
            <div className="bg-muted h-2 overflow-hidden rounded-full">
              <div className="bg-primary h-full transition-[width]" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-muted-foreground text-xs tabular-nums">
              Đã điền {fmt(run.done)}
              {run.skipped > 0 && ` · bỏ qua ${fmt(run.skipped)}`} / {fmt(run.total)} từ
              {run.status === "paused" && " · đã tạm dừng"}
              {run.status === "done" && " · xong"}
            </p>
            {run.error && <p className="text-destructive text-xs">{run.error}</p>}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {active ? (
            <Button
              variant="outline"
              disabled={run.status === "pausing"}
              onClick={() => {
                pauseRequested.current = true;
                setRun((r) => ({ ...r, status: "pausing" }));
              }}
            >
              {run.status === "pausing" ? <Loader2Icon className="animate-spin" /> : <PauseIcon />}
              {run.status === "pausing" ? "Dừng sau lô này…" : "Tạm dừng"}
            </Button>
          ) : run.status === "paused" ? (
            <Button onClick={() => void start(true)} disabled={!remaining}>
              <PlayIcon /> Tiếp tục
            </Button>
          ) : (
            <Button onClick={() => void start(false)} disabled={!remaining}>
              <LanguagesIcon /> Bắt đầu dịch {remaining ? `${fmt(remaining)} từ` : ""}
            </Button>
          )}
          {active && <Loader2Icon className="text-muted-foreground size-5 animate-spin self-center" />}
        </div>
      </CardContent>
    </Card>
  );
}
