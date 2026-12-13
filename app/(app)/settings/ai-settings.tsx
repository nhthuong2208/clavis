"use client";

import { useEffect, useState } from "react";
import { CheckCircle2Icon, Loader2Icon, PlugZapIcon, XCircleIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { testProviderAction, type TestResult } from "@/lib/ai/actions";
import {
  DEFAULT_AI_ROUTING,
  MODEL_SUGGESTIONS,
  PROVIDER_LABEL,
  TASK_LABEL,
  TEST_MODEL,
  aiRoutingSchema,
  type AIRouting,
} from "@/lib/ai/defaults";
import { loadAiRouting, saveAiRouting } from "@/lib/ai/routing";
import { AI_PROVIDERS, AI_TASKS, type AIProvider } from "@/lib/ai/types";
import { errorMessage } from "@/lib/errors";

const ENV_NAME: Record<AIProvider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
};

export function AiSettings({ available }: { available: Record<AIProvider, boolean> }) {
  const sb = useSupabase();
  const [routing, setRouting] = useState<AIRouting | null>(null);
  const [saving, setSaving] = useState(false);
  const [tests, setTests] = useState<Partial<Record<AIProvider, TestResult | "running">>>({});

  useEffect(() => {
    loadAiRouting(sb)
      .then(setRouting)
      .catch((e) => toast.error(`Không tải được cấu hình AI: ${errorMessage(e)}`));
  }, [sb]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = aiRoutingSchema.safeParse(routing);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Cấu hình không hợp lệ.");
      return;
    }
    setSaving(true);
    try {
      await saveAiRouting(sb, parsed.data);
      toast.success("Đã lưu. Request AI tiếp theo sẽ dùng model mới.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function test(provider: AIProvider) {
    const model = AI_TASKS.map((t) => routing?.[t]).find((r) => r?.provider === provider)?.model ?? TEST_MODEL[provider];
    setTests((t) => ({ ...t, [provider]: "running" }));
    const result = await testProviderAction({ provider, model }).catch(
      (e): TestResult => ({ ok: false, error: errorMessage(e) }),
    );
    setTests((t) => ({ ...t, [provider]: result }));
  }

  /** Routes every task to one provider (keeps a task's model if it already uses that provider). */
  function applyToAllTasks(provider: AIProvider) {
    if (!routing) return;
    const model = AI_TASKS.map((t) => routing[t]).find((r) => r.provider === provider)?.model ?? MODEL_SUGGESTIONS[provider][0];
    setRouting(
      Object.fromEntries(
        AI_TASKS.map((t) => [t, routing[t].provider === provider ? routing[t] : { provider, model }]),
      ) as AIRouting,
    );
    toast.info(`Đã chọn ${PROVIDER_LABEL[provider]} cho mọi tác vụ — bấm Lưu để áp dụng.`);
  }

  const anyKey = AI_PROVIDERS.some((p) => available[p]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI</CardTitle>
        <CardDescription>
          Chọn provider và model cho từng tác vụ. Gõ được tên model bất kỳ, nên khi provider ra model mới chỉ cần sửa
          chữ. API key chỉ nằm trên server.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Kết nối</h3>
          {!anyKey && (
            <p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
              Chưa có API key nào. Thêm ít nhất <code>ANTHROPIC_API_KEY</code> vào biến môi trường (Vercel → Settings →
              Environment Variables, không có tiền tố <code>NEXT_PUBLIC_</code>) rồi deploy lại.
            </p>
          )}
          <ul className="divide-y rounded-lg border">
            {AI_PROVIDERS.map((p) => {
              const t = tests[p];
              return (
                <li key={p} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <span className="flex-1 font-medium">{PROVIDER_LABEL[p]}</span>
                  {available[p] ? (
                    <>
                      {t && t !== "running" && (
                        <span
                          className={
                            t.ok
                              ? "flex items-center gap-1 text-emerald-700 dark:text-emerald-300"
                              : "flex basis-full items-start gap-1 text-red-700 sm:order-last dark:text-red-300"
                          }
                        >
                          {t.ok ? <CheckCircle2Icon className="size-4" /> : <XCircleIcon className="mt-0.5 size-4 shrink-0" />}
                          {t.ok ? `OK · ${(t.ms / 1000).toFixed(1)} giây` : t.error}
                        </span>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => applyToAllTasks(p)} disabled={!routing}>
                        Dùng cho mọi tác vụ
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => test(p)} disabled={t === "running" || !routing}>
                        {t === "running" ? <Loader2Icon className="animate-spin" /> : <PlugZapIcon />}
                        Kiểm tra kết nối
                      </Button>
                    </>
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      Chưa có key (<code>{ENV_NAME[p]}</code>)
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Định tuyến tác vụ → model</h3>
          {!routing ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <form onSubmit={save} className="space-y-3">
              <ul className="space-y-3">
                {AI_TASKS.map((task) => {
                  const route = routing[task];
                  const providers = AI_PROVIDERS.filter((p) => available[p] || p === route.provider);
                  return (
                    <li key={task} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_10rem_12rem] sm:items-center">
                      <div>
                        <p className="text-sm font-medium">{TASK_LABEL[task].name}</p>
                        <p className="text-muted-foreground text-xs">{TASK_LABEL[task].hint}</p>
                      </div>
                      <NativeSelect
                        aria-label={`Provider cho ${TASK_LABEL[task].name}`}
                        value={route.provider}
                        onChange={(e) => {
                          const provider = e.target.value as AIProvider;
                          setRouting({
                            ...routing,
                            [task]: {
                              provider,
                              model:
                                provider === DEFAULT_AI_ROUTING[task].provider
                                  ? DEFAULT_AI_ROUTING[task].model
                                  : MODEL_SUGGESTIONS[provider][0],
                            },
                          });
                        }}
                      >
                        {providers.map((p) => (
                          <option key={p} value={p}>
                            {PROVIDER_LABEL[p]}
                            {!available[p] && " (chưa có key)"}
                          </option>
                        ))}
                      </NativeSelect>
                      <Input
                        aria-label={`Model cho ${TASK_LABEL[task].name}`}
                        value={route.model}
                        list={`models-${route.provider}`}
                        onChange={(e) => setRouting({ ...routing, [task]: { ...route, model: e.target.value } })}
                        spellCheck={false}
                        autoCapitalize="off"
                      />
                    </li>
                  );
                })}
              </ul>
              {AI_PROVIDERS.map((p) => (
                <datalist key={p} id={`models-${p}`}>
                  {MODEL_SUGGESTIONS[p].map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2Icon className="animate-spin" />}
                  Lưu
                </Button>
                <Button type="button" variant="ghost" onClick={() => setRouting(DEFAULT_AI_ROUTING)}>
                  Khôi phục mặc định
                </Button>
              </div>
            </form>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
