"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExtractMode } from "@/lib/ai/prompts/extract";
import { compressImage } from "@/lib/import/image";
import { callExtract, type JobResult } from "./extract-jobs";
import { ExtractModeSelect } from "./extract-mode-select";

const MAX_IMAGES = 20;

type Picked = { id: number; file: File; url: string };

/** Source 2: photos of notebooks, slides, screenshots (PLAN §4.1). One request per image. */
export function ImageSource({
  onStart,
}: {
  onStart: (jobs: { label: string; run: () => Promise<JobResult> }[]) => void;
}) {
  const [files, setFiles] = useState<Picked[]>([]);
  const [mode, setMode] = useState<ExtractMode>("focus");
  const input = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  function add(list: FileList | null) {
    if (!list) return;
    const picked = [...list].filter((f) => f.type.startsWith("image/") || /\.(hei[cf]|jpe?g|png|webp)$/i.test(f.name));
    const items = picked.slice(0, Math.max(0, MAX_IMAGES - files.length)).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { id: nextId.current++, file, url };
    });
    setFiles((prev) => [...prev, ...items]);
  }

  function start() {
    onStart(
      files.map(({ file }, i) => ({
        label: `Ảnh ${i + 1}: ${file.name}`,
        run: async () => {
          const img = await compressImage(file);
          const entries = await callExtract({
            mode,
            label: `ảnh ${i + 1}`,
            image: { mediaType: "image/jpeg", base64: img.base64 },
          });
          return { entries, files: [img.blob] };
        },
      })),
    );
  }

  return (
    <div className="space-y-4">
      <input
        ref={input}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        className="hidden"
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      {files.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="text-muted-foreground hover:bg-muted/50 flex min-h-48 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-sm transition-colors"
        >
          <ImagePlusIcon className="size-8" />
          <span className="text-foreground font-medium">Chọn hoặc chụp ảnh</span>
          <span>Vở viết tay, slide, ảnh chụp màn hình — tối đa {MAX_IMAGES} ảnh mỗi lần</span>
        </button>
      ) : (
        <div className="space-y-2">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {files.map((f, i) => (
              <li key={f.id} className="bg-muted relative aspect-square overflow-hidden rounded-lg border">
                {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
                <img src={f.url} alt={`Ảnh ${i + 1}`} className="size-full object-cover" />
                <span className="bg-background/80 absolute bottom-1 left-1 rounded px-1 text-xs">{i + 1}</span>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((p) => p.id !== f.id))}
                  className="bg-background/80 hover:bg-background absolute top-1 right-1 flex size-8 items-center justify-center rounded-full"
                  aria-label={`Bỏ ảnh ${i + 1}`}
                >
                  <XIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          {files.length < MAX_IMAGES && (
            <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
              <ImagePlusIcon /> Thêm ảnh
            </Button>
          )}
        </div>
      )}
      <ExtractModeSelect value={mode} onChange={setMode} />
      <p className="text-muted-foreground text-xs">
        Ảnh được nén trên máy (cạnh dài ≤ 1600px) trước khi gửi cho AI. Chỉ lưu bản nén nếu bật trong Cài đặt.
      </p>
      <Button onClick={start} disabled={files.length === 0} className="w-full sm:w-auto">
        Đọc {files.length > 0 ? `${files.length} ảnh` : "ảnh"} bằng AI
      </Button>
    </div>
  );
}
