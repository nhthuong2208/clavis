"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ListChecksIcon, MapIcon, SearchIcon, SparklesIcon, XIcon } from "lucide-react";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { toast } from "sonner";
import { buttonVariants, Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { WordStatusBadge } from "@/components/word-status-badge";
import { ListStatusBadge } from "@/components/hsk/list-status-badge";
import { useStatusChange } from "@/components/hsk/use-status-change";
import { useSupabase } from "@/hooks/use-supabase";
import type { Card, Word, WordListStatus } from "@/lib/db/types";
import { LIST_STATUS_LABEL } from "@/lib/db/word-status";
import { HSK_LEVELS, hskLabel, type HskLevel } from "@/lib/hsk/levels";
import { fetchAllCards, fetchAllWords } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { plainPinyin, searchKey, toSimplified } from "@/lib/lang/zh";
import { WORD_STATUS_LABEL, wordStatus, type WordStatus } from "@/lib/srs/status";
import { isActiveStatus } from "@/lib/srs/status-change";
import { cn } from "@/lib/utils";
import { OUTSIDE_HSK_TAG } from "@/lib/import/vocab-merge";
import { WordSheet } from "./word-sheet";

const PAGE_SIZE = 100;

type IndexedWord = {
  word: Word;
  cards: Card[];
  status: WordStatus;
  active: boolean;
  keys: { pinyin: string; meaning: string; hanViet: string };
};

/**
 * Which words to list. "studying" (default) = learning + known; SRS progress filters apply to those;
 * PLAN §10.5: catalog (HSK, not studied) and ignored words are only shown on request.
 */
type View = "studying" | WordStatus | "known" | "catalog" | "ignored" | "all";

/** HSK filter: a level, words outside the HSK list, or words a vocabulary file added (PLAN §11.3). */
type HskFilter = "" | HskLevel | "none" | "file";

function matchesHsk(word: Word, filter: HskFilter) {
  if (!filter) return true;
  if (filter === "none") return word.hsk_level === null;
  if (filter === "file") return word.tags.includes(OUTSIDE_HSK_TAG);
  return word.hsk_level === filter;
}
const LIST_VIEWS: WordListStatus[] = ["known", "catalog", "ignored"];
const TARGETS: WordListStatus[] = ["learning", "known", "catalog", "ignored"];

function inView(i: IndexedWord, view: View) {
  if (view === "all") return true;
  if (view === "studying") return i.active;
  if (view === "known" || view === "catalog" || view === "ignored") return i.word.status === view;
  return i.active && i.status === view;
}


export function LibraryView() {
  const sb = useSupabase();
  const [words, setWords] = useState<Word[] | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("studying");
  const [tag, setTag] = useState("");
  const [hsk, setHsk] = useState<HskFilter>("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notEnriched, setNotEnriched] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const enrichQueue = useEnrichQueue();

  const reload = useCallback(async () => {
    try {
      const [w, c] = await Promise.all([fetchAllWords(sb), fetchAllCards(sb)]);
      setWords(w);
      setCards(c);
    } catch (e) {
      toast.error(`Không tải được kho từ: ${errorMessage(e)}`);
      setWords((prev) => prev ?? []);
    }
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load + refresh after each AI batch
    void reload();
  }, [reload, enrichQueue.version]);

  const indexed = useMemo<IndexedWord[]>(() => {
    const byWord = new Map<string, Card[]>();
    for (const c of cards) byWord.set(c.word_id, [...(byWord.get(c.word_id) ?? []), c]);
    return (words ?? []).map((word) => {
      const wc = byWord.get(word.id) ?? [];
      return {
        word,
        cards: wc,
        status: wordStatus(wc),
        active: isActiveStatus(word.status),
        keys: {
          pinyin: plainPinyin(word.reading ?? ""),
          meaning: searchKey(word.meaning_vi ?? ""),
          hanViet: searchKey(String(word.extra?.han_viet ?? "")),
        },
      };
    });
  }, [words, cards]);

  const allTags = useMemo(
    () => [...new Set(indexed.flatMap((i) => i.word.tags))].sort((a, b) => a.localeCompare(b, "vi")),
    [indexed],
  );

  const { filtered, hiddenMatches } = useMemo(() => {
    const q = query.trim();
    const qHan = toSimplified(q);
    const qKey = searchKey(q);
    const qPinyin = plainPinyin(q);
    const matches = (i: IndexedWord) =>
      !q ||
      i.word.term.includes(qHan) ||
      (qPinyin.length > 0 && i.keys.pinyin.includes(qPinyin)) ||
      i.keys.meaning.includes(qKey) ||
      i.keys.hanViet.includes(qKey);
    let hidden = 0;
    const list = indexed.filter((i) => {
      if (tag && !i.word.tags.includes(tag)) return false;
      if (!matchesHsk(i.word, hsk)) return false;
      if (notEnriched && i.word.enriched) return false;
      if (!matches(i)) return false;
      if (!inView(i, view)) {
        if (q && !i.active) hidden++;
        return false;
      }
      return true;
    });
    return { filtered: list, hiddenMatches: view === "studying" ? hidden : 0 };
  }, [indexed, query, view, tag, hsk, notEnriched]);

  const counts = useMemo(() => {
    const c = { studying: 0, all: indexed.length, new: 0, learning: 0, remembering: 0, mastered: 0, known: 0, catalog: 0, ignored: 0 };
    for (const i of indexed) {
      if (i.active) {
        c.studying++;
        c[i.status]++;
      }
      if (i.word.status !== "learning") c[i.word.status]++;
    }
    return c;
  }, [indexed]);

  const open = indexed.find((i) => i.word.id === openId) ?? null;
  // Only words being studied: the HSK catalog is not enriched in bulk (PLAN §10.7).
  const notEnrichedIds = indexed.filter((i) => i.active && !i.word.enriched).map((i) => i.word.id);

  const statusChange = useStatusChange(reload);
  const visibleIds = filtered.map((i) => i.word.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  async function applyStatus(target: WordListStatus) {
    const res = await statusChange.change([...selected], target);
    if (res) exitSelect();
  }

  if (words === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-11 w-full" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (counts.studying === 0 && counts.catalog === 0 && counts.ignored === 0) {
    return (
      <div className="text-muted-foreground space-y-4 rounded-xl border border-dashed p-8 text-center text-sm">
        <p>Kho từ đang trống.</p>
        <Link href="/import" className={buttonVariants()}>
          Nạp từ đầu tiên
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE_SIZE);
          }}
          placeholder="Tìm chữ Hán, pinyin (không dấu), nghĩa, Hán Việt…"
          className="pl-9"
        />
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <NativeSelect
          value={view}
          onChange={(e) => {
            setView(e.target.value as View);
            setLimit(PAGE_SIZE);
          }}
          aria-label="Trạng thái"
        >
          <option value="studying">Từ đang học ({counts.studying})</option>
          <optgroup label="Tiến độ ôn">
            {(Object.keys(WORD_STATUS_LABEL) as WordStatus[]).map((s) => (
              <option key={s} value={s}>
                {WORD_STATUS_LABEL[s]} ({counts[s]})
              </option>
            ))}
          </optgroup>
          <optgroup label="Danh sách">
            {LIST_VIEWS.map((s) => (
              <option key={s} value={s}>
                {s === "catalog" ? "Chưa học (HSK)" : s === "known" ? "Đã biết từ trước" : LIST_STATUS_LABEL[s]} (
                {counts[s as "known" | "catalog" | "ignored"]})
              </option>
            ))}
            <option value="all">Tất cả ({counts.all})</option>
          </optgroup>
        </NativeSelect>
        <NativeSelect value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Nhãn">
          <option value="">Mọi nhãn</option>
          {allTags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={hsk}
          onChange={(e) => {
            const next = e.target.value as HskFilter;
            setHsk(next);
            // Words from a vocabulary file are catalog words: show them even from the default view.
            if (next === "file" && view === "studying") setView("all");
            setLimit(PAGE_SIZE);
          }}
          aria-label="Cấp HSK"
        >
          <option value="">Mọi cấp HSK</option>
          {HSK_LEVELS.map((l) => (
            <option key={l} value={l}>
              {hskLabel(l)}
            </option>
          ))}
          <option value="none">Ngoài HSK</option>
          <option value="file">Ngoài HSK 2025 (từ file)</option>
        </NativeSelect>
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9">
          <Checkbox checked={notEnriched} onCheckedChange={setNotEnriched} />
          Chưa bổ sung AI
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{filtered.length.toLocaleString("vi-VN")} từ</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/hsk" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <MapIcon /> Lộ trình HSK
          </Link>
          <Button variant="outline" size="sm" onClick={() => (selecting ? exitSelect() : setSelecting(true))}>
            {selecting ? <XIcon /> : <ListChecksIcon />}
            {selecting ? "Thôi chọn" : "Chọn nhiều"}
          </Button>
        </div>
      </div>

      {notEnrichedIds.length > 0 && (
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            disabled={enrichQueue.running}
            onClick={() => enrichQueue.enqueue(notEnrichedIds)}
          >
            <SparklesIcon />
            {enrichQueue.running ? "Đang bổ sung AI…" : `Bổ sung AI cho ${notEnrichedIds.length} từ còn thiếu`}
          </Button>
        </div>
      )}

      {selecting && (
        <div className="bg-background/95 sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 rounded-xl border p-2 backdrop-blur">
          <label className="flex min-h-11 items-center gap-2 px-1 text-sm md:min-h-9">
            <Checkbox
              checked={allVisibleSelected}
              onCheckedChange={(on) => setSelected(on ? new Set(visibleIds) : new Set())}
            />
            {selected.size > 0 ? `Đã chọn ${selected.size.toLocaleString("vi-VN")}` : `Chọn cả ${visibleIds.length.toLocaleString("vi-VN")}`}
          </label>
          <NativeSelect
            className="ml-auto min-w-44"
            value=""
            disabled={selected.size === 0 || statusChange.busy}
            onChange={(e) => e.target.value && void applyStatus(e.target.value as WordListStatus)}
            aria-label="Đổi trạng thái các từ đã chọn"
          >
            <option value="">{statusChange.busy ? "Đang đổi…" : "Đổi trạng thái…"}</option>
            {TARGETS.map((t) => (
              <option key={t} value={t}>
                → {LIST_STATUS_LABEL[t]}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}

      {hiddenMatches > 0 && (
        <button
          type="button"
          onClick={() => setView("all")}
          className="text-primary min-h-11 text-sm underline-offset-4 hover:underline md:min-h-0"
        >
          + {hiddenMatches.toLocaleString("vi-VN")} từ khớp trong danh sách HSK chưa học / bỏ qua — xem tất cả
        </button>
      )}

      <ul className="divide-y rounded-xl border">
        {filtered.slice(0, limit).map((i) => (
          <li key={i.word.id}>
            <button
              type="button"
              onClick={() => (selecting ? toggle(i.word.id) : setOpenId(i.word.id))}
              aria-pressed={selecting ? selected.has(i.word.id) : undefined}
              className={cn(
                "hover:bg-muted/50 flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left transition-colors",
                selecting && selected.has(i.word.id) && "bg-primary/5",
              )}
            >
              {selecting && <Checkbox checked={selected.has(i.word.id)} tabIndex={-1} aria-hidden className="pointer-events-none" />}
              <span lang="zh" className="font-han min-w-16 text-2xl">
                {i.word.term}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-muted-foreground block text-sm">
                  {i.word.reading}
                  {i.word.hsk_level && <span className="ml-2 text-xs">{hskLabel(i.word.hsk_level as HskLevel)}</span>}
                </span>
                <span className="block truncate text-sm">{i.word.meaning_vi || "—"}</span>
              </span>
              {i.active ? (
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <WordStatusBadge status={i.status} />
                  {i.word.status === "known" && <ListStatusBadge status="known" />}
                </span>
              ) : (
                <ListStatusBadge status={i.word.status} className="shrink-0" />
              )}
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="text-muted-foreground p-6 text-center text-sm">Không có từ nào khớp.</li>
        )}
      </ul>

      {filtered.length > limit && (
        <Button variant="outline" className="w-full" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
          Xem thêm ({filtered.length - limit})
        </Button>
      )}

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
