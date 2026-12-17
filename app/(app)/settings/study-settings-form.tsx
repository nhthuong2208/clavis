"use client";

import { useEffect, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { HSK_LEVELS, hskLabel, type HskLevel } from "@/lib/hsk/levels";
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { errorMessage } from "@/lib/errors";
import { backfillContextCards } from "@/lib/db/cards";
import { Scheduler } from "@/lib/srs/scheduler";
import {
  enabledContextCardTypes,
  RETENTION_OPTIONS,
  WRITE_SOURCES,
  WRITE_SOURCE_LABEL,
  type WriteSource,
  NEW_WORD_SOURCES,
  NEW_WORD_SOURCE_LABEL,
  type NewWordSource,
  loadStudySettings,
  saveStudySettings,
  studySettingsSchema,
  type StudySettings,
} from "@/lib/settings";

export function StudySettingsForm() {
  const sb = useSupabase();
  const [settings, setSettings] = useState<StudySettings | null>(null);
  /** Settings as last saved, to detect card types that were just switched on. */
  const [saved, setSaved] = useState<StudySettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadStudySettings(sb)
      .then((s) => {
        setSettings(s);
        setSaved(s);
      })
      .catch((e) => toast.error(`Không tải được cài đặt: ${errorMessage(e)}`));
  }, [sb]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = studySettingsSchema.safeParse(settings);
    if (!parsed.success) {
      toast.error("Giá trị không hợp lệ: từ mới 0–200/ngày, lượt ôn 1–2000/ngày.");
      return;
    }
    setSaving(true);
    try {
      await saveStudySettings(sb, parsed.data);
      const before = saved ? enabledContextCardTypes(saved) : [];
      const switchedOn = enabledContextCardTypes(parsed.data).filter((t) => !before.includes(t));
      setSaved(parsed.data);
      if (switchedOn.length > 0) {
        const scheduler = await Scheduler.create(parsed.data.retention, parsed.data.fsrsWeights);
        const added = await backfillContextCards(sb, scheduler, switchedOn);
        toast.success(
          added > 0 ? `Đã lưu. Mở thêm ${added} thẻ, rải đều trong 7 ngày tới.` : "Đã lưu cài đặt.",
        );
      } else {
        toast.success("Đã lưu cài đặt.");
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Học tập</CardTitle>
        <CardDescription>Áp dụng từ phiên ôn tiếp theo.</CardDescription>
      </CardHeader>
      <CardContent>
        {!settings ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="level">Trình độ</Label>
              <Input
                id="level"
                value={settings.level}
                onChange={(e) => setSettings({ ...settings, level: e.target.value })}
              />
              <p className="text-muted-foreground text-xs">Dùng trong mọi yêu cầu gửi AI.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="newPerDay">Từ mới mỗi ngày</Label>
                <Input
                  id="newPerDay"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={200}
                  value={settings.newPerDay}
                  onChange={(e) => setSettings({ ...settings, newPerDay: e.target.valueAsNumber })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="maxReviews">Lượt ôn tối đa/ngày</Label>
                <Input
                  id="maxReviews"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={2000}
                  value={settings.maxReviewsPerDay}
                  onChange={(e) => setSettings({ ...settings, maxReviewsPerDay: e.target.valueAsNumber })}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <div className="space-y-1.5">
                <Label htmlFor="newWordSource">Nguồn từ mới</Label>
                <NativeSelect
                  id="newWordSource"
                  value={settings.newWordSource}
                  onChange={(e) => setSettings({ ...settings, newWordSource: e.target.value as NewWordSource })}
                >
                  {NEW_WORD_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {NEW_WORD_SOURCE_LABEL[s]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hskLevel">Cấp đang học</Label>
                <NativeSelect
                  id="hskLevel"
                  value={settings.hskLevel}
                  onChange={(e) => setSettings({ ...settings, hskLevel: e.target.value as HskLevel })}
                >
                  {HSK_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {hskLabel(l)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <p className="text-muted-foreground text-xs sm:col-span-2">
                Lộ trình HSK lấy từ chưa học theo thứ tự đề cương: các cấp thấp hơn còn sót trước, rồi tới cấp đang học.
                Từ được lấy chuyển sang “Đang học” và được AI bổ sung khi xuất hiện lúc ôn.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="retention">Mức ghi nhớ mong muốn (retention)</Label>
              <NativeSelect
                id="retention"
                value={settings.retention}
                onChange={(e) =>
                  setSettings({ ...settings, retention: Number(e.target.value) as StudySettings["retention"] })
                }
              >
                {RETENTION_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {Math.round(r * 100)}%{r === 0.9 ? " (khuyên dùng)" : r === 0.85 ? " (ít ôn hơn)" : " (ôn nhiều hơn)"}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm font-medium">Loại thẻ</legend>
              <p className="text-muted-foreground text-xs">
                Nhận diện và Nhớ lại luôn bật. Các thẻ dưới đây mở sau khi thẻ Nhớ lại được ôn lần đầu (Điền vào câu / Nói
                cụm cần từ đã có câu ví dụ / cụm). Bật một loại mới sẽ mở thẻ cho các từ đã đủ điều kiện, rải trong 7 ngày.
              </p>
              <ToggleRow
                checked={settings.enableCloze}
                onChange={(v) => setSettings({ ...settings, enableCloze: v })}
                label="Điền vào câu (cloze)"
              />
              <ToggleRow
                checked={settings.enableChunk}
                onChange={(v) => setSettings({ ...settings, enableChunk: v })}
                label="Nói cụm (chunk)"
              />
              <ToggleRow
                checked={settings.enableListen}
                onChange={(v) => setSettings({ ...settings, enableListen: v })}
                label="Nghe (listen) — nghe phát âm, nhớ lại từ"
              />
            </fieldset>
            <ToggleRow
              checked={settings.autoSpeak}
              onChange={(v) => setSettings({ ...settings, autoSpeak: v })}
              label="Tự phát âm khi hiện thẻ Nhận diện"
            />
            <ToggleRow
              checked={settings.autoEnrich}
              onChange={(v) => setSettings({ ...settings, autoEnrich: v })}
              label="Tự bổ sung AI sau khi nạp từ"
            />
            <fieldset className="space-y-3 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">Luyện chữ (nhìn nghĩa → ra chữ)</legend>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="writeNewPerDay">Từ mới mỗi ngày</Label>
                  <Input
                    id="writeNewPerDay"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={settings.writeNewPerDay}
                    onChange={(e) => setSettings({ ...settings, writeNewPerDay: e.target.valueAsNumber })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="writeMaxReviews">Lượt ôn tối đa/ngày</Label>
                  <Input
                    id="writeMaxReviews"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    value={settings.writeMaxReviews}
                    onChange={(e) => setSettings({ ...settings, writeMaxReviews: e.target.valueAsNumber })}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
                <div className="space-y-1.5">
                  <Label htmlFor="writeSource">Thứ tự từ mới</Label>
                  <NativeSelect
                    id="writeSource"
                    value={settings.writeSource}
                    onChange={(e) => setSettings({ ...settings, writeSource: e.target.value as WriteSource })}
                  >
                    {WRITE_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {WRITE_SOURCE_LABEL[s]}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="writeStartLevel">Cấp bắt đầu</Label>
                  <NativeSelect
                    id="writeStartLevel"
                    value={settings.writeStartLevel}
                    onChange={(e) => setSettings({ ...settings, writeStartLevel: e.target.value as HskLevel })}
                  >
                    {HSK_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {hskLabel(l)}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
              <ToggleRow
                checked={settings.writeShowPinyin}
                onChange={(v) => setSettings({ ...settings, writeShowPinyin: v })}
                label="Hiện pinyin cùng nghĩa"
              />
              <p className="text-muted-foreground text-xs">
                Từ đang học / đã biết chưa luyện chữ được lấy trước, rồi tới lộ trình từ cấp bắt đầu. Thẻ Luyện chữ có
                lịch ôn riêng và không trộn vào trang Ôn tập; một từ không ôn cả hai trong cùng một ngày.
              </p>
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="keepSourceFiles">File gốc khi nạp từ ảnh / PDF</Label>
              <NativeSelect
                id="keepSourceFiles"
                value={settings.keepSourceFiles}
                onChange={(e) =>
                  setSettings({ ...settings, keepSourceFiles: e.target.value as StudySettings["keepSourceFiles"] })
                }
              >
                <option value="compressed">Lưu ảnh đã nén (mặc định)</option>
                <option value="none">Không lưu file gốc sau khi nạp</option>
              </NativeSelect>
              <p className="text-muted-foreground text-xs">
                PDF không bao giờ được lưu; nếu bật, chỉ lưu ảnh nén của các trang đã đọc bằng ảnh.
              </p>
            </div>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2Icon className="animate-spin" />}
              Lưu
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function ToggleRow({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      {label}
    </label>
  );
}
