"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckIcon, ListPlusIcon, Loader2Icon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { Button } from "@/components/ui/button";
import { useSupabase } from "@/hooks/use-supabase";
import { findExistingWords, importWords } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { normalizeTerm, toPinyin } from "@/lib/lang/zh";
import { loadStudySettings } from "@/lib/settings";
import { Scheduler } from "@/lib/srs/scheduler";
import { isActiveStatus } from "@/lib/srs/status-change";

/** Source label given to words added from the Context page. */
export const CONTEXT_LABEL = "Ngữ cảnh";

export type LibraryItem = { zh: string; py?: string | null; vi?: string | null };

/** Adds new words (skipping blanks / duplicates); queues AI enrichment if enabled. Returns added terms. */
async function addWords(sb: SupabaseClient, items: LibraryItem[], enqueue: (ids: string[]) => void) {
  const byTerm = new Map<string, LibraryItem>();
  for (const it of items) {
    const term = normalizeTerm(it.zh);
    if (term && !byTerm.has(term)) byTerm.set(term, it);
  }
  if (byTerm.size === 0) return [];
  const settings = await loadStudySettings(sb);
  const scheduler = await Scheduler.create(settings.retention, settings.fsrsWeights);
  // HSK catalog / ignored words already have a row: study them instead (PLAN §10.5).
  const found = await findExistingWords(sb, [...byTerm.keys()]);
  const res = await importWords(sb, scheduler, {
    newWords: [...byTerm]
      .filter(([term]) => !found.has(term))
      .map(([term, it]) => ({
        term,
        reading: it.py?.trim() || toPinyin(term),
        meaning_vi: it.vi?.trim() || null,
      })),
    existing: [],
    promote: [...found.values()]
      .filter((w) => !isActiveStatus(w.status))
      .map((w) => ({ word: w, meaning: byTerm.get(w.term)?.vi ?? null })),
    label: CONTEXT_LABEL,
    kind: "manual",
  });
  if (settings.autoEnrich) enqueue([...res.addedIds, ...res.promotedIds]);
  return [...byTerm.keys()];
}

/** Which of `terms` are already in the library (normalised); updates when words are added here. */
export function useLibraryTerms(terms: string[]) {
  const sb = useSupabase();
  const key = useMemo(() => [...new Set(terms.map(normalizeTerm).filter(Boolean))].sort().join("|"), [terms]);
  const [known, setKnown] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    findExistingWords(sb, key.split("|"))
      .then(
        (found) =>
          !cancelled &&
          setKnown(new Set([...found.values()].filter((w) => isActiveStatus(w.status)).map((w) => w.term))),
      )
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [sb, key]);

  const markAdded = useCallback((term: string) => setKnown((s) => new Set(s).add(normalizeTerm(term))), []);
  const has = useCallback((term: string) => known.has(normalizeTerm(term)), [known]);
  return { has, markAdded };
}

/** "Thêm vào kho" for a chunk / word found on the Context page. */
export function AddToLibraryButton({
  zh,
  py,
  vi,
  inLibrary,
  onAdded,
  size = "sm",
}: {
  zh: string;
  py?: string | null;
  vi?: string | null;
  inLibrary: boolean;
  onAdded: (term: string) => void;
  size?: "sm" | "icon-sm";
}) {
  const sb = useSupabase();
  const enrichQueue = useEnrichQueue();
  const [busy, setBusy] = useState(false);
  const term = normalizeTerm(zh);

  if (!term) return null;
  if (inLibrary) {
    return (
      <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-xs">
        <CheckIcon className="size-3.5" /> Trong kho
      </span>
    );
  }

  async function add() {
    setBusy(true);
    try {
      await addWords(sb, [{ zh, py, vi }], enrichQueue.enqueue);
      toast.success(`Đã thêm ${term} vào kho.`);
      onAdded(term);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="outline"
      size={size}
      onClick={add}
      disabled={busy}
      aria-label={`Thêm ${term} vào kho`}
      className="shrink-0"
    >
      {busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
      {size === "sm" && "Thêm vào kho"}
    </Button>
  );
}

/** "Thêm tất cả vào kho" for the items not yet in the library. */
export function AddAllToLibraryButton({
  items,
  has,
  onAdded,
}: {
  items: LibraryItem[];
  has: (term: string) => boolean;
  onAdded: (term: string) => void;
}) {
  const sb = useSupabase();
  const enrichQueue = useEnrichQueue();
  const [busy, setBusy] = useState(false);
  const missing = items.filter((it) => normalizeTerm(it.zh) && !has(it.zh));
  const count = new Set(missing.map((it) => normalizeTerm(it.zh))).size;
  if (count === 0) return null;

  async function addAll() {
    setBusy(true);
    try {
      const added = await addWords(sb, missing, enrichQueue.enqueue);
      added.forEach(onAdded);
      toast.success(`Đã thêm ${added.length} từ/cụm vào kho.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={addAll} disabled={busy}>
      {busy ? <Loader2Icon className="animate-spin" /> : <ListPlusIcon />}
      Thêm tất cả vào kho ({count})
    </Button>
  );
}
