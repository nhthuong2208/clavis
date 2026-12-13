"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckIcon, Loader2Icon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { Button } from "@/components/ui/button";
import { useSupabase } from "@/hooks/use-supabase";
import { findExistingWords, importWords } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { normalizeTerm, toPinyin } from "@/lib/lang/zh";
import { loadStudySettings } from "@/lib/settings";
import { Scheduler } from "@/lib/srs/scheduler";

/** Source label given to words added from the Context page. */
export const CONTEXT_LABEL = "Ngữ cảnh";

/** Which of `terms` are already in the library (normalised); updates when words are added here. */
export function useLibraryTerms(terms: string[]) {
  const sb = useSupabase();
  const key = useMemo(() => [...new Set(terms.map(normalizeTerm).filter(Boolean))].sort().join("|"), [terms]);
  const [known, setKnown] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    findExistingWords(sb, key.split("|"))
      .then((found) => !cancelled && setKnown(new Set(found.keys())))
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
      const settings = await loadStudySettings(sb);
      const scheduler = await Scheduler.create(settings.retention);
      const res = await importWords(sb, scheduler, {
        newWords: [{ term, reading: py?.trim() || toPinyin(term), meaning_vi: vi?.trim() || null }],
        existing: [],
        label: CONTEXT_LABEL,
        kind: "manual",
      });
      if (settings.autoEnrich) enrichQueue.enqueue(res.addedIds);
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
