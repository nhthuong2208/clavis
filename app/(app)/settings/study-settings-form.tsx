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
import { Skeleton } from "@/components/ui/skeleton";
import { useSupabase } from "@/hooks/use-supabase";
import { errorMessage } from "@/lib/errors";
import {
  RETENTION_OPTIONS,
  loadStudySettings,
  saveStudySettings,
  studySettingsSchema,
  type StudySettings,
} from "@/lib/settings";

export function StudySettingsForm() {
  const sb = useSupabase();
  const [settings, setSettings] = useState<StudySettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadStudySettings(sb)
      .then(setSettings)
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
      toast.success("Đã lưu cài đặt.");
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
                Nhận diện và Nhớ lại luôn bật. Điền vào câu và Nói cụm mở sau khi thẻ Nhớ lại được ôn lần đầu và từ đã
                có câu ví dụ / cụm (thường do AI bổ sung).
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
            </fieldset>
            <ToggleRow
              checked={settings.autoEnrich}
              onChange={(v) => setSettings({ ...settings, autoEnrich: v })}
              label="Tự bổ sung AI sau khi nạp từ"
            />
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
