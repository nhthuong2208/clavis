"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SearchIcon, SparklesIcon } from "lucide-react";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { toast } from "sonner";
import { buttonVariants, Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { WordStatusBadge } from "@/components/word-status-badge";
import { useSupabase } from "@/hooks/use-supabase";
import type { Card, Word } from "@/lib/db/types";
import { fetchAllCards, fetchAllWords } from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { plainPinyin, searchKey, toSimplified } from "@/lib/lang/zh";
import { WORD_STATUS_LABEL, wordStatus, type WordStatus } from "@/lib/srs/status";
import { WordSheet } from "./word-sheet";

const PAGE_SIZE = 100;

type IndexedWord = {
  word: Word;
  cards: Card[];
  status: WordStatus;
  keys: { pinyin: string; meaning: string; hanViet: string };
};


export function LibraryView() {
  const sb = useSupabase();
  const [words, setWords] = useState<Word[] | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"" | WordStatus>("");
  const [tag, setTag] = useState("");
  const [level, setLevel] = useState("");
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
  const allLevels = useMemo(
    () => [...new Set(indexed.map((i) => i.word.level).filter((l): l is string => !!l))].sort(),
    [indexed],
  );

  const filtered = useMemo(() => {
    const q = query.trim();
    const qHan = toSimplified(q);
    const qKey = searchKey(q);
    const qPinyin = plainPinyin(q);
    return indexed.filter((i) => {
      if (status && i.status !== status) return false;
      if (tag && !i.word.tags.includes(tag)) return false;
      if (level && i.word.level !== level) return false;
      if (notEnriched && i.word.enriched) return false;
      if (!q) return true;
      return (
        i.word.term.includes(qHan) ||
        (qPinyin.length > 0 && i.keys.pinyin.includes(qPinyin)) ||
        i.keys.meaning.includes(qKey) ||
        i.keys.hanViet.includes(qKey)
      );
    });
  }, [indexed, query, status, tag, level, notEnriched]);

  const counts = useMemo(() => {
    const c: Record<WordStatus, number> = { new: 0, learning: 0, remembering: 0, mastered: 0 };
    for (const i of indexed) c[i.status]++;
    return c;
  }, [indexed]);

  const open = indexed.find((i) => i.word.id === openId) ?? null;
  const notEnrichedIds = indexed.filter((i) => !i.word.enriched).map((i) => i.word.id);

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

  if (words.length === 0) {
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
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as "" | WordStatus)} aria-label="Trạng thái">
          <option value="">Mọi trạng thái ({indexed.length})</option>
          {(Object.keys(WORD_STATUS_LABEL) as WordStatus[]).map((s) => (
            <option key={s} value={s}>
              {WORD_STATUS_LABEL[s]} ({counts[s]})
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Nhãn">
          <option value="">Mọi nhãn</option>
          {allTags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Cấp HSK">
          <option value="">Mọi cấp HSK</option>
          {allLevels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9">
          <Checkbox checked={notEnriched} onCheckedChange={setNotEnriched} />
          Chưa bổ sung AI
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{filtered.length} từ</p>
        {notEnrichedIds.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={enrichQueue.running}
            onClick={() => enrichQueue.enqueue(notEnrichedIds)}
          >
            <SparklesIcon />
            {enrichQueue.running ? "Đang bổ sung AI…" : `Bổ sung AI cho ${notEnrichedIds.length} từ còn thiếu`}
          </Button>
        )}
      </div>

      <ul className="divide-y rounded-xl border">
        {filtered.slice(0, limit).map((i) => (
          <li key={i.word.id}>
            <button
              type="button"
              onClick={() => setOpenId(i.word.id)}
              className="hover:bg-muted/50 flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left transition-colors"
            >
              <span lang="zh" className="font-han min-w-16 text-2xl">
                {i.word.term}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-muted-foreground block text-sm">{i.word.reading}</span>
                <span className="block truncate text-sm">{i.word.meaning_vi || "—"}</span>
              </span>
              <WordStatusBadge status={i.status} className="shrink-0" />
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
