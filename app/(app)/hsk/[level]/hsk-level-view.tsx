"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, CheckCheckIcon, Loader2Icon, ZapIcon } from "lucide-react";
import { toast } from "sonner";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { LevelBar, LevelLegend, startedPercent } from "@/components/hsk/level-bar";
import { ListStatusBadge } from "@/components/hsk/list-status-badge";
import { useStatusChange } from "@/components/hsk/use-status-change";
import { WordStatusBadge } from "@/components/word-status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { groupProgress, loadGroupWords } from "@/lib/db/hsk";
import type { Card, Word, WordListStatus } from "@/lib/db/types";
import { LIST_STATUS_LABEL } from "@/lib/db/word-status";
import { errorMessage } from "@/lib/errors";
import { FILE_GROUP, groupLabel, hskLabel, isHskLevel, type RoadmapGroup } from "@/lib/hsk/levels";
import { loadStudySettings, saveStudySettings, type StudySettings } from "@/lib/settings";
import { wordStatus } from "@/lib/srs/status";
import { cn } from "@/lib/utils";
import { WordSheet } from "../../library/word-sheet";

const PAGE_SIZE = 100;

/** "HSK5·128": level and STT of a word in the vocabulary file (PLAN §11.3). */
function fileOrder(word: Word) {
  const level = word.extra?.file_level;
  const stt = word.extra?.file_stt;
  return [isHskLevel(level) ? hskLabel(level) : null, stt ?? null].filter((x) => x !== null).join("·");
}
const FILTERS: ("" | WordListStatus)[] = ["", "catalog", "learning", "known", "ignored"];

export function HskLevelView({ level }: { level: RoadmapGroup }) {
  const isFile = level === FILE_GROUP;
  const label = groupLabel(level);
  const sb = useSupabase();
  const { version } = useEnrichQueue();
  const [data, setData] = useState<{ words: Word[]; cards: Card[] } | null>(null);
  const [settings, setSettings] = useState<StudySettings | null>(null);
  const [filter, setFilter] = useState<"" | WordListStatus>("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([loadGroupWords(sb, level), loadStudySettings(sb)]);
      setData(d);
      setSettings(s);
    } catch (e) {
      toast.error(`Không tải được ${label}: ${errorMessage(e)}`);
    }
  }, [sb, level, label]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load + refresh after AI batches
    void reload();
  }, [reload, version]);

  const statusChange = useStatusChange(reload);

  const items = useMemo(() => {
    const byWord = new Map<string, Card[]>();
    for (const c of data?.cards ?? []) byWord.set(c.word_id, [...(byWord.get(c.word_id) ?? []), c]);
    return (data?.words ?? []).map((word) => {
      const cards = byWord.get(word.id) ?? [];
      return { word, cards, status: wordStatus(cards) };
    });
  }, [data]);

  if (!data || !settings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-28 w-full rounded-xl" />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  }

  const progress = groupProgress(level, data.words, data.cards);
  const catalogIds = data.words.filter((w) => w.status === "catalog").map((w) => w.id);
  const counts = Object.fromEntries(FILTERS.map((f) => [f, f ? data.words.filter((w) => w.status === f).length : data.words.length]));
  const filtered = items.filter((i) => !filter || i.word.status === filter);
  const open = items.find((i) => i.word.id === openId) ?? null;
  const isCurrent = settings.hskLevel === level;

  async function makeCurrent() {
    if (!isHskLevel(level)) return;
    try {
      const next = { ...settings!, hskLevel: level };
      await saveStudySettings(sb, next);
      setSettings(next);
      toast.success(`Lộ trình từ mới sẽ lấy tới hết ${hskLabel(level)}.`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <Link href="/hsk" className="text-muted-foreground inline-flex min-h-11 items-center gap-1 text-sm md:min-h-0">
          <ArrowLeftIcon className="size-4" /> Lộ trình HSK
        </Link>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-2xl font-semibold tracking-tight">{label}</h1>
          <span className="text-muted-foreground text-sm tabular-nums">
            {startedPercent(progress)}% · {(progress.total - progress.counts.catalog).toLocaleString("vi-VN")}/
            {progress.total.toLocaleString("vi-VN")} từ đã vào kho học
          </span>
        </div>
      </header>

      <section className="space-y-3 rounded-xl border p-4">
        <LevelBar progress={progress} />
        <LevelLegend progress={progress} />
        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap">
          {!isFile && (
            <Link
              href={`/hsk/${level}/triage`}
              className={cn(buttonVariants(), catalogIds.length === 0 && "pointer-events-none opacity-50")}
              aria-disabled={catalogIds.length === 0}
            >
              <ZapIcon /> Lướt nhanh cấp này
            </Link>
          )}
          <Button variant="outline" disabled={catalogIds.length === 0 || statusChange.busy} onClick={() => setConfirmAll(true)}>
            {statusChange.busy ? <Loader2Icon className="animate-spin" /> : <CheckCheckIcon />}
            Đánh dấu cả {isFile ? "nhóm" : "cấp"} đã biết…
          </Button>
          {!isCurrent && !isFile && (
            <Button variant="ghost" onClick={makeCurrent}>
              Đặt làm cấp đang học
            </Button>
          )}
        </div>
      </section>

      <div role="tablist" aria-label="Lọc theo trạng thái" className="flex gap-1 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f || "all"}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => {
              setFilter(f);
              setLimit(PAGE_SIZE);
            }}
            className={cn(
              "min-h-11 shrink-0 rounded-full border px-3 text-sm transition-colors md:min-h-8",
              filter === f ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted text-muted-foreground",
            )}
          >
            {f ? LIST_STATUS_LABEL[f] : "Tất cả"} ({counts[f].toLocaleString("vi-VN")})
          </button>
        ))}
      </div>

      <ul className="divide-y rounded-xl border">
        {filtered.slice(0, limit).map((i) => (
          <li key={i.word.id}>
            <button
              type="button"
              onClick={() => setOpenId(i.word.id)}
              className="hover:bg-muted/50 flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors"
            >
              <span className="text-muted-foreground w-12 shrink-0 text-xs tabular-nums">
                {isFile ? fileOrder(i.word) : i.word.hsk_order}
              </span>
              <span lang="zh" className="font-han min-w-14 text-xl">
                {i.word.term}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-muted-foreground block text-sm">{i.word.reading}</span>
                <span className="block truncate text-sm">{i.word.meaning_vi || i.word.pos || "—"}</span>
              </span>
              {i.word.status === "learning" ? (
                <WordStatusBadge status={i.status} className="shrink-0" />
              ) : (
                <ListStatusBadge status={i.word.status} className="shrink-0" />
              )}
            </button>
          </li>
        ))}
        {filtered.length === 0 && <li className="text-muted-foreground p-6 text-center text-sm">Không có từ nào.</li>}
      </ul>
      {filtered.length > limit && (
        <Button variant="outline" className="w-full" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
          Xem thêm ({(filtered.length - limit).toLocaleString("vi-VN")})
        </Button>
      )}

      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Đánh dấu {label} đã biết?</AlertDialogTitle>
            <AlertDialogDescription>
              {catalogIds.length.toLocaleString("vi-VN")} từ chưa học sẽ chuyển sang “Đã biết”. Mỗi từ có thẻ Nhận diện và
              Nhớ lại, lần ôn đầu rải đều trong 14–28 ngày tới. Từ đang học giữ nguyên. Bạn có thể hoàn tác ngay sau đó.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmAll(false);
                void statusChange.change(catalogIds, "known");
              }}
            >
              Đánh dấu đã biết
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <WordSheet
        item={open}
        onOpenChange={(o) => !o && setOpenId(null)}
        onChanged={reload}
        onDeleted={() => {
          setOpenId(null);
          void reload();
        }}
      />
    </div>
  );
}
