import type { LanguagePack } from "./types";
import { zhPack } from "./zh";

/** Registered language packs. Add a new language here (and to the language picker when it exists). */
export const LANGUAGE_PACKS: Record<string, LanguagePack> = { [zhPack.code]: zhPack };

export const DEFAULT_LANGUAGE = zhPack.code;

export function getLanguagePack(code: string | null | undefined): LanguagePack {
  return LANGUAGE_PACKS[code ?? DEFAULT_LANGUAGE] ?? LANGUAGE_PACKS[DEFAULT_LANGUAGE];
}

export type { LanguagePack };
