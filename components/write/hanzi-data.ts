"use client";

import type { CharacterJson } from "hanzi-writer";

/**
 * PLAN §11.6: Hanzi Writer stroke data, served from /hanzi-data (copied from hanzi-writer-data on
 * install) and cached by the service worker, so characters practised once also work offline.
 */
const cache = new Map<string, Promise<CharacterJson | null>>();

export function loadCharData(char: string): Promise<CharacterJson | null> {
  let hit = cache.get(char);
  if (!hit) {
    hit = fetch(`/hanzi-data/${encodeURIComponent(char)}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<CharacterJson>) : null))
      .catch(() => null);
    cache.set(char, hit);
    // A network error shouldn't stick: let the next call try again.
    void hit.then((data) => data === null && cache.delete(char));
  }
  return hit;
}

/** True when every character of the term has stroke data (else "Viết tay" falls back to "Gõ chữ"). */
export async function hasStrokeData(term: string) {
  const chars = [...term];
  if (!chars.length || chars.some((c) => !/\p{Script=Han}/u.test(c))) return false;
  const data = await Promise.all(chars.map(loadCharData));
  return data.every(Boolean);
}

/** Loader in the shape Hanzi Writer expects. */
export function charDataLoader(char: string, onLoad: (data: CharacterJson) => void, onError: (err?: unknown) => void) {
  void loadCharData(char).then((data) => (data ? onLoad(data) : onError(new Error(`No stroke data for ${char}`))));
}

/**
 * Hanzi Writer only understands hex/rgb colours (it animates between them), so the theme tokens
 * can't be passed as CSS variables; these mirror --foreground / --primary / --muted-foreground.
 */
export function writerColors() {
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  return dark
    ? { strokeColor: "#f5f5f5", outlineColor: "#3f3f46", drawingColor: "#e4e4e7", highlightColor: "#f0876a", radicalColor: null }
    : { strokeColor: "#1c1c1c", outlineColor: "#e4e4e7", drawingColor: "#27272a", highlightColor: "#c2410c", radicalColor: null };
}
