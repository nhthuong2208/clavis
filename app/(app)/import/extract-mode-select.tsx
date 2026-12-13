"use client";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { EXTRACT_MODES, EXTRACT_MODE_LABEL, type ExtractMode } from "@/lib/ai/prompts/extract";

export function ExtractModeSelect({ value, onChange }: { value: ExtractMode; onChange: (m: ExtractMode) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="extract-mode">Lấy những từ nào</Label>
      <NativeSelect id="extract-mode" value={value} onChange={(e) => onChange(e.target.value as ExtractMode)}>
        {EXTRACT_MODES.map((m) => (
          <option key={m} value={m}>
            {EXTRACT_MODE_LABEL[m]}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
