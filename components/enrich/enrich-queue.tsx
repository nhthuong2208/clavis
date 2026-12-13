"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SparklesIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ENRICH_BATCH_SIZE } from "@/lib/ai/prompts/enrich";

type EnrichState = {
  running: boolean;
  total: number;
  done: number;
  failed: number;
};

type EnrichQueueValue = EnrichState & {
  /** Adds words to the background queue (duplicates are ignored). */
  enqueue: (wordIds: string[]) => void;
  cancel: () => void;
  /** Increments after every saved batch — reload data when it changes. */
  version: number;
  isQueued: (wordId: string) => boolean;
};

const EnrichQueueContext = createContext<EnrichQueueValue | null>(null);

export function useEnrichQueue() {
  const value = useContext(EnrichQueueContext);
  if (!value) throw new Error("useEnrichQueue must be used inside <EnrichQueueProvider>");
  return value;
}

type BatchResponse = { enriched: string[]; missing: string[]; error?: string; code?: string };

async function postBatch(wordIds: string[]): Promise<{ ok: true; data: BatchResponse } | { ok: false; status: number; error: string; code?: string }> {
  try {
    const res = await fetch("/api/ai/enrich", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordIds }),
    });
    // An expired session is redirected to /login by the proxy (HTML, not JSON).
    if (res.redirected || !res.headers.get("content-type")?.includes("application/json")) {
      return { ok: false, status: 401, error: "Phiên đăng nhập đã hết, hãy tải lại trang và đăng nhập." };
    }
    const data = (await res.json().catch(() => ({}))) as BatchResponse;
    if (!res.ok) return { ok: false, status: res.status, error: data.error ?? `Lỗi ${res.status}`, code: data.code };
    if (!Array.isArray(data.enriched) || !Array.isArray(data.missing)) {
      return { ok: false, status: 500, error: "Phản hồi không hợp lệ từ server." };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0, error: "Mất kết nối mạng." };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Errors that will not go away by retrying the next batch. */
const FATAL = new Set(["no_key", "auth"]);

/**
 * Client-side background queue for the `enrich` task (PLAN §4.1): sends batches of
 * ENRICH_BATCH_SIZE words to /api/ai/enrich one at a time and keeps running while
 * the user moves between pages. Words left over (tab closed, errors) simply stay
 * `enriched = false` and can be queued again from the library.
 */
export function EnrichQueueProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<EnrichState>({ running: false, total: 0, done: 0, failed: 0 });
  const [version, setVersion] = useState(0);
  const pending = useRef<string[]>([]);
  const queued = useRef(new Set<string>());
  const running = useRef(false);
  const cancelled = useRef(false);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    cancelled.current = false;
    setState((s) => ({ ...s, running: true }));
    let enrichedTotal = 0;
    let failedTotal = 0;

    while (pending.current.length > 0 && !cancelled.current) {
      const batch = pending.current.slice(0, ENRICH_BATCH_SIZE);
      let result = await postBatch(batch);
      if (!result.ok && (result.status === 429 || result.status === 0 || result.status >= 500) && !cancelled.current) {
        await sleep(result.status === 429 ? 20_000 : 3_000);
        result = await postBatch(batch);
      }
      pending.current = pending.current.slice(batch.length);
      batch.forEach((id) => queued.current.delete(id));

      if (result.ok) {
        enrichedTotal += result.data.enriched.length;
        failedTotal += result.data.missing.length;
        setState((s) => ({
          ...s,
          done: s.done + result.data.enriched.length,
          failed: s.failed + result.data.missing.length,
        }));
        setVersion((v) => v + 1);
      } else {
        failedTotal += batch.length;
        setState((s) => ({ ...s, failed: s.failed + batch.length }));
        if (FATAL.has(result.code ?? "") || result.status === 401) {
          toast.error(result.error);
          failedTotal += pending.current.length;
          pending.current.forEach((id) => queued.current.delete(id));
          pending.current = [];
          break;
        }
        toast.error(`Một lô bổ sung AI bị lỗi: ${result.error}`);
      }
    }

    running.current = false;
    if (cancelled.current) {
      pending.current.forEach((id) => queued.current.delete(id));
      pending.current = [];
    }
    if (enrichedTotal > 0) {
      toast.success(
        `Đã bổ sung AI cho ${enrichedTotal} từ${failedTotal > 0 ? ` · ${failedTotal} từ chưa xong (thử lại sau)` : ""}.`,
      );
    }
    setState({ running: false, total: 0, done: 0, failed: 0 });
  }, []);

  const enqueue = useCallback(
    (wordIds: string[]) => {
      const fresh = wordIds.filter((id) => !queued.current.has(id));
      if (fresh.length === 0) return;
      fresh.forEach((id) => queued.current.add(id));
      pending.current.push(...fresh);
      setState((s) => ({ ...s, total: s.total + fresh.length }));
      void run();
    },
    [run],
  );

  const cancel = useCallback(() => {
    cancelled.current = true;
  }, []);

  // Warn before closing the tab mid-run (remaining words can be queued again later).
  useEffect(() => {
    if (!state.running) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [state.running]);

  const value = useMemo<EnrichQueueValue>(
    () => ({ ...state, enqueue, cancel, version, isQueued: (id) => queued.current.has(id) }),
    [state, enqueue, cancel, version],
  );

  return (
    <EnrichQueueContext.Provider value={value}>
      {children}
      <EnrichProgress />
    </EnrichQueueContext.Provider>
  );
}

function EnrichProgress() {
  const { running, total, done, failed, cancel } = useEnrichQueue();
  if (!running || total === 0) return null;
  const processed = done + failed;
  const percent = Math.round((processed / total) * 100);
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-card fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-50 rounded-xl border p-3 shadow-lg md:right-6 md:bottom-6 md:left-auto md:w-80"
    >
      <div className="flex items-center gap-2 text-sm">
        <SparklesIcon className="text-primary size-4 shrink-0 animate-pulse" />
        <p className="flex-1">
          Đang bổ sung AI: <strong>{processed}</strong>/{total} từ
          {failed > 0 && <span className="text-muted-foreground"> · {failed} lỗi</span>}
        </p>
        <Button variant="ghost" size="icon-sm" onClick={cancel} aria-label="Dừng bổ sung AI" title="Dừng">
          <XIcon />
        </Button>
      </div>
      <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full">
        <div className="bg-primary h-full transition-[width]" style={{ width: `${Math.max(4, percent)}%` }} />
      </div>
    </div>
  );
}
