import type { SupabaseClient } from "@supabase/supabase-js";

export type NoteKind = "compare" | "dialog" | "drill";

export type Note<P = unknown> = {
  id: string;
  kind: NoteKind;
  title: string | null;
  payload: P;
  created_at: string;
};

export async function listNotes(sb: SupabaseClient, kind: NoteKind, limit = 50) {
  const { data, error } = await sb
    .from("notes")
    .select("id, kind, title, created_at")
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as Omit<Note, "payload">[];
}

export async function getNote<P>(sb: SupabaseClient, id: string) {
  const { data, error } = await sb.from("notes").select("*").eq("id", id).single();
  if (error) throw error;
  return data as Note<P>;
}

export async function createNote<P>(sb: SupabaseClient, kind: NoteKind, title: string, payload: P) {
  const { data, error } = await sb.from("notes").insert({ kind, title, payload }).select("*").single();
  if (error) throw error;
  return data as Note<P>;
}

export async function updateNotePayload<P>(sb: SupabaseClient, id: string, payload: P) {
  const { error } = await sb.from("notes").update({ payload }).eq("id", id);
  if (error) throw error;
}

export async function deleteNote(sb: SupabaseClient, id: string) {
  const { error } = await sb.from("notes").delete().eq("id", id);
  if (error) throw error;
}
