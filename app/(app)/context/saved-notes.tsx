"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2Icon } from "lucide-react";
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
import { useSupabase } from "@/hooks/use-supabase";
import { deleteNote, listNotes, type Note, type NoteKind } from "@/lib/db/notes";
import { errorMessage } from "@/lib/errors";

type NoteRow = Omit<Note, "payload">;

/** Saved lessons of one kind (`notes`), newest first. `version` bumps reload the list. */
export function SavedNotes({
  kind,
  version,
  activeId,
  onOpen,
  onDeleted,
  displayTitle,
}: {
  kind: NoteKind;
  /** Optional formatter for the title shown in the list. */
  displayTitle?: (title: string | null) => string;
  version: number;
  activeId?: string | null;
  onOpen: (id: string) => void;
  onDeleted?: (id: string) => void;
}) {
  const sb = useSupabase();
  const [notes, setNotes] = useState<NoteRow[] | null>(null);
  const [confirm, setConfirm] = useState<NoteRow | null>(null);

  const reload = useCallback(() => {
    listNotes(sb, kind)
      .then(setNotes)
      .catch((e) => {
        toast.error(errorMessage(e));
        setNotes([]);
      });
  }, [sb, kind]);

  useEffect(() => {
    reload();
  }, [reload, version]);

  async function remove(note: NoteRow) {
    try {
      await deleteNote(sb, note.id);
      setNotes((prev) => prev?.filter((n) => n.id !== note.id) ?? null);
      onDeleted?.(note.id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  if (!notes || notes.length === 0) return null;

  return (
    <section className="space-y-2">
      <h2 className="text-muted-foreground text-sm font-semibold">Đã lưu</h2>
      <ul className="divide-y rounded-xl border">
        {notes.map((n) => (
          <li key={n.id} className="flex items-center gap-1 pr-1">
            <button
              type="button"
              onClick={() => onOpen(n.id)}
              className={`hover:bg-muted/50 min-h-11 flex-1 px-3 py-2 text-left text-sm ${activeId === n.id ? "font-semibold" : ""}`}
            >
              <span lang="zh" className="block truncate">
                {(displayTitle ? displayTitle(n.title) : n.title) || "(không tên)"}
              </span>
              <span className="text-muted-foreground block text-xs">
                {new Date(n.created_at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}
              </span>
            </button>
            <Button variant="ghost" size="icon-sm" onClick={() => setConfirm(n)} aria-label="Xoá">
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xoá bài đã lưu?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && (displayTitle ? displayTitle(confirm.title) : confirm.title)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              onClick={() => confirm && void remove(confirm)}
            >
              Xoá
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Shown while a (slow) AI request runs. */
export function AiWorking({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-sm">
      <span className="bg-primary/60 size-3 animate-ping rounded-full" />
      <p>{children}</p>
    </div>
  );
}
