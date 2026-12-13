"use client";

import { useState } from "react";
import { CheckIcon, LightbulbIcon, Loader2Icon, SparklesIcon, Volume2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSupabase } from "@/hooks/use-supabase";
import { callAI } from "@/lib/ai/client";
import { compareOutputSchema, type CompareResult, type SuggestResult } from "@/lib/ai/prompts/compare";
import { compareWordsError, parseCompareWords } from "@/lib/context/compare-input";
import { createNote, getNote } from "@/lib/db/notes";
import { errorMessage } from "@/lib/errors";
import { speak } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { AddToLibraryButton, useLibraryTerms } from "./add-to-library";
import { AiWorking, SavedNotes } from "./saved-notes";

const payloadSchema = z.object({ words: z.array(z.string()), result: compareOutputSchema });
type ComparePayload = z.infer<typeof payloadSchema>;

/** PLAN §4.3a — Phân biệt từ dễ nhầm (task `compare`). */
export function CompareTool() {
  const sb = useSupabase();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<null | "compare" | "suggest">(null);
  const [groups, setGroups] = useState<SuggestResult["groups"] | null>(null);
  const [lesson, setLesson] = useState<{ id: string | null; payload: ComparePayload } | null>(null);
  const [version, setVersion] = useState(0);

  async function compare(raw: string | string[]) {
    const words = parseCompareWords(raw);
    const problem = compareWordsError(words);
    if (problem) {
      toast.error(problem);
      return;
    }
    setInput(words.join(" "));
    setBusy("compare");
    setLesson(null);
    try {
      const { result } = await callAI<{ result: CompareResult; words: string[] }>("/api/ai/compare", { words });
      const payload = { words, result };
      let id: string | null = null;
      try {
        id = (await createNote(sb, "compare", result.title || words.join(" · "), payload)).id;
        setVersion((v) => v + 1);
      } catch (e) {
        toast.warning(`Chưa lưu được bài: ${errorMessage(e)}`);
      }
      setLesson({ id, payload });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function suggest() {
    setBusy("suggest");
    try {
      const { groups } = await callAI<SuggestResult>("/api/ai/compare", { suggest: true });
      setGroups(groups);
      if (groups.length === 0) toast.info("AI chưa tìm thấy nhóm dễ nhầm nào trong kho.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function open(id: string) {
    try {
      const note = await getNote<unknown>(sb, id);
      const parsed = payloadSchema.safeParse(note.payload);
      if (!parsed.success) throw new Error("Dữ liệu bài đã lưu không hợp lệ.");
      setLesson({ id, payload: parsed.data });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-6">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void compare(input);
        }}
      >
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="知道 认识 了解"
            lang="zh"
            className="font-han"
            aria-label="Các từ cần phân biệt (2–4 từ)"
          />
          <Button type="submit" disabled={!!busy || !input.trim()}>
            {busy === "compare" && <Loader2Icon className="animate-spin" />}
            Phân biệt
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={suggest} disabled={!!busy}>
            {busy === "suggest" ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
            Gợi ý từ kho của tôi
          </Button>
          <span className="text-muted-foreground text-xs">Nhập 2–4 từ, cách nhau bởi dấu cách hoặc 、</span>
        </div>
        {groups && groups.length > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {groups.map((g) => (
              <li key={g.words.join()}>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void compare(g.words)}
                  className="hover:bg-muted/50 w-full rounded-lg border p-3 text-left transition-colors"
                >
                  <span lang="zh" className="font-han block text-lg">
                    {g.words.join(" · ")}
                  </span>
                  <span className="text-muted-foreground block text-xs">{g.reason}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      {busy === "compare" && <AiWorking>AI đang soạn bài phân biệt… (model mạnh, có thể mất 30–60 giây)</AiWorking>}
      {lesson && <CompareView key={lesson.id ?? "new"} payload={lesson.payload} />}

      <SavedNotes
        kind="compare"
        version={version}
        activeId={lesson?.id}
        onOpen={open}
        onDeleted={(id) => lesson?.id === id && setLesson(null)}
      />
    </div>
  );
}

function CompareView({ payload }: { payload: ComparePayload }) {
  const { result } = payload;
  const library = useLibraryTerms(result.items.flatMap((i) => [i.word, ...i.collocations]));
  return (
    <article className="space-y-5">
      <header className="space-y-2">
        <h2 lang="zh" className="font-han text-2xl">
          {result.title}
        </h2>
        <p>{result.summary}</p>
      </header>

      <div className="grid gap-3 md:grid-cols-2">
        {result.items.map((item) => (
          <section key={item.word} className="bg-card space-y-3 rounded-xl border p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <button type="button" onClick={() => speak(item.word)} className="flex items-center gap-1">
                  <span lang="zh" className="font-han text-3xl">
                    {item.word}
                  </span>
                  <Volume2Icon className="text-muted-foreground size-4" />
                </button>
                <p className="text-primary">{item.py}</p>
              </div>
              <AddToLibraryButton
                zh={item.word}
                py={item.py}
                inLibrary={library.has(item.word)}
                onAdded={library.markAdded}
                size="icon-sm"
              />
            </div>
            <p className="font-medium">{item.core}</p>
            <p className="text-muted-foreground text-sm">{item.usage}</p>
            {item.collocations.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {item.collocations.map((c) => (
                  <li key={c} className="bg-muted flex items-center gap-1 rounded-md py-0.5 pr-0.5 pl-2">
                    <button type="button" lang="zh" className="font-han" onClick={() => speak(c)}>
                      {c}
                    </button>
                    {!library.has(c) && (
                      <AddToLibraryButton zh={c} inLibrary={false} onAdded={library.markAdded} size="icon-sm" />
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="space-y-0.5 text-sm">
              <p className="flex items-start gap-1.5">
                <CheckIcon className="mt-1 size-4 shrink-0 text-emerald-600" />
                <span>
                  <button type="button" lang="zh" className="font-han text-base" onClick={() => speak(item.example.zh)}>
                    {item.example.zh}
                  </button>
                  <span className="text-muted-foreground block text-xs">{item.example.py}</span>
                  <span className="block">{item.example.vi}</span>
                </span>
              </p>
              {item.common_mistake.zh && (
                <p className="flex items-start gap-1.5 pt-2">
                  <XIcon className="mt-1 size-4 shrink-0 text-red-600" />
                  <span>
                    <span lang="zh" className="font-han text-base line-through decoration-red-500/60">
                      {item.common_mistake.zh}
                    </span>
                    <span className="block">{item.common_mistake.why}</span>
                  </span>
                </p>
              )}
            </div>
          </section>
        ))}
      </div>

      {result.tips.length > 0 && (
        <section className="space-y-2 rounded-xl bg-amber-500/10 p-4">
          <h3 className="flex items-center gap-1.5 font-semibold">
            <LightbulbIcon className="size-4" /> Mẹo nhớ
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {result.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      {result.quiz.length > 0 && <Quiz quiz={result.quiz} />}
    </article>
  );
}

function Quiz({ quiz }: { quiz: CompareResult["quiz"] }) {
  const [picked, setPicked] = useState<(string | null)[]>(() => quiz.map(() => null));
  const answered = picked.filter((p) => p !== null).length;
  const correct = picked.filter((p, i) => p === quiz[i].answer).length;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Luyện tập</h3>
        {answered > 0 && (
          <Badge variant="secondary">
            Đúng {correct}/{answered}
            {answered === quiz.length && ` · ${Math.round((correct / quiz.length) * 100)}%`}
          </Badge>
        )}
      </div>
      <ol className="space-y-3">
        {quiz.map((q, i) => {
          const choice = picked[i];
          return (
            <li key={i} className="space-y-2 rounded-xl border p-4">
              <p lang="zh" className="font-han text-lg">
                {i + 1}. {choice ? q.sentence.replace(/_{2,}|（\s*）|\(\s*\)/, `【${q.answer}】`) : q.sentence}
              </p>
              <p className="text-muted-foreground text-sm">{q.vi}</p>
              <div className="flex flex-wrap gap-2">
                {q.options.map((o) => {
                  const isAnswer = o === q.answer;
                  return (
                    <Button
                      key={o}
                      variant="outline"
                      disabled={choice !== null}
                      onClick={() => setPicked((p) => p.map((v, j) => (j === i ? o : v)))}
                      className={cn(
                        "font-han text-base disabled:opacity-100",
                        choice !== null && isAnswer && "border-emerald-500 bg-emerald-500/10",
                        choice === o && !isAnswer && "border-red-500 bg-red-500/10",
                      )}
                      lang="zh"
                    >
                      {o}
                    </Button>
                  );
                })}
              </div>
              {choice !== null && (
                <p className={cn("text-sm", choice === q.answer ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300")}>
                  {choice === q.answer ? "Chính xác! " : `Chưa đúng — đáp án: ${q.answer}. `}
                  <span className="text-foreground">{q.explain}</span>
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
