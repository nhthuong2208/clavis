"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ExtractMode } from "@/lib/ai/prompts/extract";
import type { ParsedEntry } from "@/lib/import/parse-text";

export type JobResult = { entries: ParsedEntry[]; files?: Blob[] };

export type ExtractJob = {
  id: number;
  label: string;
  status: "waiting" | "running" | "done" | "error";
  result?: JobResult;
  error?: string;
  run: () => Promise<JobResult>;
};

export class ExtractError extends Error {
  constructor(
    message: string,
    readonly fatal: boolean,
  ) {
    super(message);
  }
}

/** Max requests in flight (PLAN §4.1: at most 2 images in parallel). */
const CONCURRENCY = 2;

export type ExtractBody =
  | { mode: ExtractMode; label?: string; text: string }
  | { mode: ExtractMode; label?: string; image: { mediaType: "image/jpeg"; base64: string } };

/** Calls /api/ai/extract; "fatal" errors (no key, bad key, signed out) stop the whole run. */
export async function callExtract(body: ExtractBody): Promise<ParsedEntry[]> {
  let res: Response;
  try {
    res = await fetch("/api/ai/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ExtractError("Mất kết nối mạng.", false);
  }
  if (res.redirected || !res.headers.get("content-type")?.includes("application/json")) {
    throw new ExtractError("Phiên đăng nhập đã hết, hãy tải lại trang và đăng nhập.", true);
  }
  const data = (await res.json().catch(() => ({}))) as { entries?: ParsedEntry[]; error?: string; code?: string };
  if (!res.ok) {
    throw new ExtractError(data.error ?? `Lỗi ${res.status}`, data.code === "no_key" || data.code === "auth" || res.status === 401);
  }
  return data.entries ?? [];
}

/** Runs extraction jobs with limited concurrency and per-job status / retry. */
export function useExtractJobs() {
  const [jobs, setJobs] = useState<ExtractJob[]>([]);
  const jobsRef = useRef<ExtractJob[]>([]);
  const active = useRef(0);
  const stopped = useRef(false);
  const nextId = useRef(0);
  /** Latest `pump`, so a finished job can start the next one without a self-reference. */
  const pumpRef = useRef<() => void>(() => undefined);

  const update = useCallback((id: number, patch: Partial<ExtractJob>) => {
    jobsRef.current = jobsRef.current.map((j) => (j.id === id ? { ...j, ...patch } : j));
    setJobs(jobsRef.current);
  }, []);

  const pump = useCallback(() => {
    while (active.current < CONCURRENCY && !stopped.current) {
      const job = jobsRef.current.find((j) => j.status === "waiting");
      if (!job) return;
      active.current++;
      update(job.id, { status: "running", error: undefined });
      job
        .run()
        .then((result) => update(job.id, { status: "done", result }))
        .catch((e: unknown) => {
          const message = e instanceof Error ? e.message : String(e);
          update(job.id, { status: "error", error: message });
          if (e instanceof ExtractError && e.fatal) {
            stopped.current = true;
            for (const j of jobsRef.current) {
              if (j.status === "waiting") update(j.id, { status: "error", error: "Đã dừng do lỗi ở trên." });
            }
          }
        })
        .finally(() => {
          active.current--;
          pumpRef.current();
        });
    }
  }, [update]);

  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  const start = useCallback(
    (items: { label: string; run: () => Promise<JobResult> }[]) => {
      stopped.current = false;
      jobsRef.current = items.map((it) => ({ ...it, id: nextId.current++, status: "waiting" as const }));
      setJobs(jobsRef.current);
      pump();
    },
    [pump],
  );

  const retry = useCallback(
    (id?: number) => {
      stopped.current = false;
      for (const j of jobsRef.current) {
        if (j.status === "error" && (id === undefined || j.id === id)) update(j.id, { status: "waiting", error: undefined });
      }
      pump();
    },
    [pump, update],
  );

  const cancel = useCallback(() => {
    stopped.current = true;
    for (const j of jobsRef.current) {
      if (j.status === "waiting") update(j.id, { status: "error", error: "Đã huỷ." });
    }
  }, [update]);

  const reset = useCallback(() => {
    stopped.current = true;
    jobsRef.current = [];
    setJobs([]);
  }, []);

  const settled = jobs.length > 0 && jobs.every((j) => j.status === "done" || j.status === "error");
  return { jobs, start, retry, cancel, reset, settled };
}
