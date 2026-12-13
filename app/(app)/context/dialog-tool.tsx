"use client";

import { useState } from "react";
import { Loader2Icon, Volume2Icon } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useSupabase } from "@/hooks/use-supabase";
import { callAI } from "@/lib/ai/client";
import { DIALOG_TOPICS, dialogOutputSchema, type DialogResult } from "@/lib/ai/prompts/dialog";
import { createNote, getNote } from "@/lib/db/notes";
import { errorMessage } from "@/lib/errors";
import { speak } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { AddToLibraryButton, useLibraryTerms } from "./add-to-library";
import { AiWorking, SavedNotes } from "./saved-notes";

const payloadSchema = z.object({ topic: z.string(), result: dialogOutputSchema });
type DialogPayload = z.infer<typeof payloadSchema>;

/** PLAN §4.3c — Hội thoại theo tình huống (task `dialog`). */
export function DialogTool() {
  const sb = useSupabase();
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<{ id: string | null; payload: DialogPayload } | null>(null);
  const [version, setVersion] = useState(0);

  async function write(chosen: string) {
    const t = chosen.trim();
    if (t.length < 2) return;
    setTopic(t);
    setBusy(true);
    setDialog(null);
    try {
      const { result } = await callAI<{ result: DialogResult }>("/api/ai/dialog", { topic: t });
      const payload = { topic: t, result };
      let id: string | null = null;
      try {
        id = (await createNote(sb, "dialog", result.title || t, payload)).id;
        setVersion((v) => v + 1);
      } catch (e) {
        toast.warning(`Chưa lưu được hội thoại: ${errorMessage(e)}`);
      }
      setDialog({ id, payload });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function open(id: string) {
    try {
      const note = await getNote<unknown>(sb, id);
      const parsed = payloadSchema.safeParse(note.payload);
      if (!parsed.success) throw new Error("Dữ liệu hội thoại đã lưu không hợp lệ.");
      setDialog({ id, payload: parsed.data });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <ul className="flex flex-wrap gap-2">
          {DIALOG_TOPICS.map((t) => (
            <li key={t}>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void write(t)}>
                {t}
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void write(topic);
          }}
        >
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Hoặc nhập chủ đề, ví dụ: hỏi mượn tiền bạn thân"
            aria-label="Chủ đề hội thoại"
            maxLength={200}
          />
          <Button type="submit" disabled={busy || topic.trim().length < 2}>
            {busy && <Loader2Icon className="animate-spin" />}
            Viết
          </Button>
        </form>
      </div>

      {busy && <AiWorking>AI đang viết hội thoại…</AiWorking>}
      {dialog && <DialogView key={dialog.id ?? "new"} payload={dialog.payload} />}

      <SavedNotes
        kind="dialog"
        version={version}
        activeId={dialog?.id}
        onOpen={open}
        onDeleted={(id) => dialog?.id === id && setDialog(null)}
      />
    </div>
  );
}

function DialogView({ payload }: { payload: DialogPayload }) {
  const { result } = payload;
  const [showPinyin, setShowPinyin] = useState(true);
  const [showVi, setShowVi] = useState(true);
  const library = useLibraryTerms(result.chunks.map((c) => c.zh));

  return (
    <article className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{result.title}</h2>
        <div className="flex gap-4 text-sm">
          <label className="flex min-h-11 items-center gap-2 md:min-h-9">
            <Checkbox checked={showPinyin} onCheckedChange={setShowPinyin} /> Pinyin
          </label>
          <label className="flex min-h-11 items-center gap-2 md:min-h-9">
            <Checkbox checked={showVi} onCheckedChange={setShowVi} /> Bản dịch
          </label>
        </div>
      </header>

      <ol className="space-y-2">
        {result.lines.map((line, i) => {
          const isA = line.who.trim().toUpperCase() !== "B";
          return (
            <li key={i} className={cn("flex", isA ? "justify-start" : "justify-end")}>
              <button
                type="button"
                onClick={() => speak(line.zh)}
                className={cn(
                  "max-w-[85%] rounded-2xl px-4 py-2 text-left transition-colors",
                  isA ? "bg-muted hover:bg-muted/70 rounded-tl-sm" : "bg-primary/10 hover:bg-primary/15 rounded-tr-sm",
                )}
              >
                <span className="text-muted-foreground block text-xs">{line.who}</span>
                <span lang="zh" className="font-han block text-lg">
                  {line.zh}
                </span>
                {showPinyin && <span className="text-primary block text-xs">{line.py}</span>}
                {showVi && <span className="text-muted-foreground block text-sm">{line.vi}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="text-muted-foreground flex items-center gap-1 text-xs">
        <Volume2Icon className="size-3.5" /> Bấm vào câu để nghe.
      </p>

      {result.chunks.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Cụm hay</h3>
          <ul className="divide-y rounded-xl border">
            {result.chunks.map((c) => (
              <li key={c.zh} className="flex items-center gap-3 px-3 py-2">
                <button type="button" onClick={() => speak(c.zh)} className="min-w-0 flex-1 text-left">
                  <span lang="zh" className="font-han text-lg">
                    {c.zh}
                  </span>{" "}
                  {c.is_new && (
                    <Badge variant="outline" className="ml-1 align-middle">
                      mới
                    </Badge>
                  )}
                  <span className="text-primary block text-xs">{c.py}</span>
                  <span className="block text-sm">{c.vi}</span>
                </button>
                <AddToLibraryButton
                  zh={c.zh}
                  py={c.py}
                  vi={c.vi}
                  inLibrary={library.has(c.zh)}
                  onAdded={library.markAdded}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
