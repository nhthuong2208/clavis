"use client";

import { useEffect, useState } from "react";
import { Loader2Icon, PlusIcon, RotateCcwIcon, SparklesIcon, Trash2Icon, Volume2Icon, XIcon } from "lucide-react";
import { useEnrichQueue } from "@/components/enrich/enrich-queue";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { WordStatusBadge } from "@/components/word-status-badge";
import { HskLevelBadge } from "@/components/hsk/list-status-badge";
import { useStatusChange } from "@/components/hsk/use-status-change";
import { NativeSelect } from "@/components/ui/native-select";
import { LIST_STATUS_LABEL } from "@/lib/db/word-status";
import { useSupabase } from "@/hooks/use-supabase";
import type { Card, ContextKind, Word, WordContext, WordListStatus } from "@/lib/db/types";
import {
  addContext,
  deleteContext,
  deleteWord,
  fetchContexts,
  resetWordProgress,
  updateContext,
  updateWord,
} from "@/lib/db/words";
import { errorMessage } from "@/lib/errors";
import { normalizeTerm, toPinyin } from "@/lib/lang/zh";
import { speak } from "@/lib/speech";
import { unlockContextCards } from "@/lib/db/cards";
import { enabledContextCardTypes, loadStudySettings } from "@/lib/settings";
import { Scheduler, State } from "@/lib/srs/scheduler";
import type { WordStatus } from "@/lib/srs/status";
import { cn } from "@/lib/utils";

type Item = { word: Word; cards: Card[]; status: WordStatus };

const CARD_LABEL: Record<string, string> = {
  recognize: "Nhận diện",
  recall: "Nhớ lại",
  cloze: "Điền vào câu",
  chunk: "Nói cụm",
  listen: "Nghe",
};

export function WordSheet({
  item,
  onOpenChange,
  onChanged,
  onDeleted,
}: {
  item: Item | null;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void | Promise<void>;
  onDeleted: () => void;
}) {
  return (
    <Sheet open={!!item} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        {item && (
          <WordDetail
            key={`${item.word.id}:${item.word.updated_at}`}
            item={item}
            onChanged={onChanged}
            onDeleted={onDeleted}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function WordDetail({
  item,
  onChanged,
  onDeleted,
}: {
  item: Item;
  onChanged: () => void | Promise<void>;
  onDeleted: () => void;
}) {
  const sb = useSupabase();
  const { word } = item;
  const [form, setForm] = useState({
    term: word.term,
    reading: word.reading ?? "",
    hanViet: String(word.extra?.han_viet ?? ""),
    meaning: word.meaning_vi ?? "",
    pos: word.pos ?? "",
    level: word.level ?? "",
    note: word.note ?? "",
    tags: word.tags.join(", "),
  });
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<null | "delete" | "reset">(null);
  const enrichQueue = useEnrichQueue();
  const enriching = enrichQueue.running && enrichQueue.isQueued(word.id);
  const statusChange = useStatusChange(onChanged);
  const active = word.status === "learning" || word.status === "known";
  const otherReadings = Array.isArray(word.extra?.readings) ? (word.extra.readings as string[]) : [];

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function save() {
    const term = normalizeTerm(form.term);
    if (!term) {
      toast.error("Chữ Hán không được để trống.");
      return;
    }
    setSaving(true);
    try {
      const extra = { ...word.extra, han_viet: form.hanViet.trim() || undefined };
      await updateWord(sb, word.id, {
        term,
        reading: form.reading.trim() || null,
        meaning_vi: form.meaning.trim() || null,
        pos: form.pos.trim() || null,
        level: form.level.trim() || null,
        note: form.note.trim() || null,
        tags: [...new Set(form.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean))],
        extra: JSON.parse(JSON.stringify(extra)),
      });
      toast.success("Đã lưu.");
      await onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function runConfirmed() {
    const action = confirm;
    setConfirm(null);
    try {
      if (action === "delete") {
        await deleteWord(sb, word.id);
        toast.success(`Đã xoá ${word.term}.`);
        onDeleted();
      } else if (action === "reset") {
        const settings = await loadStudySettings(sb);
        await resetWordProgress(sb, await Scheduler.create(settings.retention, settings.fsrsWeights), word.id);
        toast.success("Từ đã được đưa về trạng thái Mới.");
        await onChanged();
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="flex items-center gap-2">
          <span lang="zh" className="font-han text-3xl">
            {word.term}
          </span>
          <Button variant="ghost" size="icon" aria-label="Phát âm" onClick={() => speak(word.term)}>
            <Volume2Icon className="size-5" />
          </Button>
        </SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-2">
          <HskLevelBadge level={word.hsk_level} />
          {active && <WordStatusBadge status={item.status} />}
          {item.cards.map((c) => (
            <span key={c.id} className="text-xs">
              {CARD_LABEL[c.card_type] ?? c.card_type}:{" "}
              {c.fsrs.state === State.New
                ? "chưa học"
                : `đến hạn ${new Date(c.due).toLocaleDateString("vi-VN")}`}
            </span>
          ))}
        </SheetDescription>
      </SheetHeader>

      <div className="space-y-6 p-4">
        <section className="flex flex-wrap items-center gap-3">
          <Label htmlFor="word-status" className="shrink-0">
            Trạng thái
          </Label>
          <NativeSelect
            id="word-status"
            className="min-w-40 flex-1"
            value={word.status}
            disabled={statusChange.busy}
            onChange={(e) => void statusChange.change([word.id], e.target.value as WordListStatus)}
          >
            {(Object.keys(LIST_STATUS_LABEL) as WordListStatus[]).map((s) => (
              <option key={s} value={s}>
                {LIST_STATUS_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
          <p className="text-muted-foreground w-full text-xs">
            {word.status === "catalog"
              ? "Có trong danh sách HSK, chưa học: chưa có thẻ ôn."
              : word.status === "ignored"
                ? "Không học: thẻ ôn (nếu có) tạm ngưng, lịch sử được giữ."
                : word.status === "known"
                  ? "Đã biết từ trước: thẻ ôn đầu tiên đến hạn sau 2–4 tuần."
                  : "Đang học: thẻ mở dần theo lượt ôn."}
            {otherReadings.length > 0 && (
              <>
                {" "}
                Cách đọc khác: <span className="text-foreground">{otherReadings.join(", ")}</span>.
              </>
            )}
            {typeof word.extra?.gloss_en === "string" && (
              <>
                {" "}
                Tiếng Anh: <span className="text-foreground">{word.extra.gloss_en}</span>.
              </>
            )}
            {typeof word.extra?.pinyin_alt === "string" && (
              <>
                {" "}
                Pinyin trong file: <span className="text-foreground">{word.extra.pinyin_alt}</span>.
              </>
            )}
          </p>
        </section>
        <Separator />
        <section className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Chữ Hán">
              <Input value={form.term} onChange={set("term")} lang="zh" className="font-han" />
            </Field>
            <Field label="Pinyin">
              <div className="flex gap-1">
                <Input value={form.reading} onChange={set("reading")} />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Tạo pinyin tự động"
                  title="Tạo pinyin tự động"
                  onClick={() => setForm((f) => ({ ...f, reading: toPinyin(normalizeTerm(f.term)) }))}
                >
                  <RotateCcwIcon />
                </Button>
              </div>
            </Field>
            <Field label="Hán Việt">
              <Input value={form.hanViet} onChange={set("hanViet")} placeholder="chú ý" />
            </Field>
            <Field label="Loại từ">
              <Input value={form.pos} onChange={set("pos")} placeholder="động từ" />
            </Field>
          </div>
          <Field label="Nghĩa tiếng Việt">
            <Input value={form.meaning} onChange={set("meaning")} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cấp">
              <Input value={form.level} onChange={set("level")} placeholder="HSK4" list="hsk-levels" />
              <datalist id="hsk-levels">
                {["HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6", "HSK7-9"].map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </Field>
            <Field label="Nhãn (cách nhau bởi dấu phẩy)">
              <Input value={form.tags} onChange={set("tags")} placeholder="Bài 12" />
            </Field>
          </div>
          <Field label="Lưu ý cách dùng / dễ nhầm với">
            <Textarea value={form.note} onChange={set("note")} />
          </Field>
          <Button onClick={save} disabled={saving} className="w-full">
            {saving && <Loader2Icon className="animate-spin" />}
            Lưu thay đổi
          </Button>
        </section>

        <Separator />
        <ContextsEditor wordId={word.id} />
        <Separator />

        <section className="space-y-1.5">
          <Button
            variant="outline"
            className="w-full"
            disabled={enriching}
            onClick={() => enrichQueue.enqueue([word.id])}
          >
            {enriching ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
            {enriching ? "Đang bổ sung AI…" : word.enriched ? "Bổ sung lại bằng AI" : "Bổ sung bằng AI"}
          </Button>
          <p className="text-muted-foreground text-xs">
            AI điền pinyin, Hán Việt, loại từ, cấp, cụm và câu ví dụ. Nội dung bạn đã viết được giữ nguyên; cụm/ví dụ do
            AI tạo trước đó sẽ được thay mới.
          </p>
        </section>

        <section className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => setConfirm("reset")} className="flex-1" disabled={!active}>
            <RotateCcwIcon /> Học lại từ đầu
          </Button>
          <Button variant="destructive" onClick={() => setConfirm("delete")} className="flex-1">
            <Trash2Icon /> Xoá từ
          </Button>
        </section>
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "delete" ? `Xoá ${word.term}?` : "Học lại từ đầu?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "delete"
                ? "Từ, cụm, câu ví dụ và lịch sử ôn của từ này sẽ bị xoá vĩnh viễn."
                : "Tiến độ ôn của từ này sẽ được đặt lại về Mới. Lịch sử ôn vẫn được giữ."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction
              onClick={runConfirmed}
              className={cn(confirm === "delete" && "bg-destructive text-white hover:bg-destructive/90")}
            >
              {confirm === "delete" ? "Xoá" : "Đặt lại"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-muted-foreground text-xs">{label}</Label>
      {children}
    </div>
  );
}

const SECTIONS: { kind: ContextKind; title: string; placeholder: string }[] = [
  { kind: "chunk", title: "Cụm thường dùng", placeholder: "引起注意" },
  { kind: "example", title: "Câu ví dụ", placeholder: "过马路要注意安全。" },
];

function ContextsEditor({ wordId }: { wordId: string }) {
  const sb = useSupabase();
  const [items, setItems] = useState<WordContext[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchContexts(sb, [wordId])
      .then((rows) => !cancelled && setItems(rows))
      .catch((e) => {
        toast.error(errorMessage(e));
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sb, wordId]);

  if (!items) {
    return <Loader2Icon className="text-muted-foreground mx-auto size-5 animate-spin" />;
  }

  return (
    <div className="space-y-6">
      {SECTIONS.map((section) => (
        <section key={section.kind} className="space-y-2">
          <h3 className="text-sm font-semibold">{section.title}</h3>
          <ul className="space-y-2">
            {items
              .filter((c) => c.kind === section.kind)
              .map((c) => (
                <ContextRow
                  key={c.id}
                  ctx={c}
                  onSaved={(updated) => setItems((prev) => prev!.map((p) => (p.id === updated.id ? updated : p)))}
                  onDeleted={() => setItems((prev) => prev!.filter((p) => p.id !== c.id))}
                />
              ))}
          </ul>
          <NewContextForm
            placeholder={section.placeholder}
            onAdd={async (input) => {
              try {
                const created = await addContext(sb, wordId, { ...input, kind: section.kind });
                setItems((prev) => [...prev!, created]);
                // A new example/chunk may unlock cloze/chunk cards (if recall was reviewed already).
                void (async () => {
                  const settings = await loadStudySettings(sb);
                  const scheduler = await Scheduler.create(settings.retention, settings.fsrsWeights);
                  await unlockContextCards(sb, scheduler, [wordId], enabledContextCardTypes(settings));
                })().catch(() => undefined);
              } catch (e) {
                toast.error(errorMessage(e));
                throw e;
              }
            }}
          />
        </section>
      ))}
    </div>
  );
}

function ContextRow({
  ctx,
  onSaved,
  onDeleted,
}: {
  ctx: WordContext;
  onSaved: (c: WordContext) => void;
  onDeleted: () => void;
}) {
  const sb = useSupabase();
  const [draft, setDraft] = useState({
    text: ctx.text,
    reading: ctx.reading ?? "",
    translation: ctx.translation_vi ?? "",
  });
  const dirty =
    draft.text !== ctx.text || draft.reading !== (ctx.reading ?? "") || draft.translation !== (ctx.translation_vi ?? "");

  async function save() {
    try {
      onSaved(
        await updateContext(sb, ctx.id, {
          text: draft.text.trim(),
          reading: draft.reading.trim() || null,
          translation_vi: draft.translation.trim() || null,
        }),
      );
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function remove() {
    try {
      await deleteContext(sb, ctx.id);
      onDeleted();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <li className="space-y-1.5 rounded-lg border p-2">
      <div className="flex gap-1">
        <Input
          value={draft.text}
          onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
          lang="zh"
          className="font-han"
        />
        <Button variant="ghost" size="icon" aria-label="Phát âm" onClick={() => speak(draft.text)}>
          <Volume2Icon />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Xoá" onClick={remove}>
          <XIcon />
        </Button>
      </div>
      <Input
        value={draft.reading}
        onChange={(e) => setDraft((d) => ({ ...d, reading: e.target.value }))}
        placeholder="pinyin"
      />
      <Input
        value={draft.translation}
        onChange={(e) => setDraft((d) => ({ ...d, translation: e.target.value }))}
        placeholder="nghĩa tiếng Việt"
      />
      {dirty && (
        <Button size="sm" onClick={save} disabled={!draft.text.trim()}>
          Lưu
        </Button>
      )}
    </li>
  );
}

function NewContextForm({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (input: { text: string; reading: string | null; translation_vi: string | null }) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [translation, setTranslation] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    try {
      await onAdd({ text: value, reading: toPinyinSentence(value), translation_vi: translation.trim() || null });
      setText("");
      setTranslation("");
    } catch {
      // toast shown by caller
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        lang="zh"
        className="font-han"
      />
      {text.trim() && (
        <Input value={translation} onChange={(e) => setTranslation(e.target.value)} placeholder="nghĩa tiếng Việt" />
      )}
      <Button type="submit" variant="outline" size="sm" disabled={busy || !text.trim()}>
        <PlusIcon /> Thêm
      </Button>
    </form>
  );
}

/** Pinyin for a phrase/sentence: syllables separated by spaces, punctuation kept out. */
function toPinyinSentence(text: string) {
  const han = text.replace(/[^\p{Script=Han}]/gu, "");
  return han ? toPinyin(han.length <= 4 ? han : text) : null;
}
