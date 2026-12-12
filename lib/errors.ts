/** Human-readable Vietnamese message from a Supabase/JS error. */
export function errorMessage(error: unknown) {
  if (error && typeof error === "object") {
    const e = error as { code?: string; message?: string };
    if (e.code === "23505") return "Từ này đã có trong kho.";
    if (e.message) return e.message;
  }
  return String(error);
}
