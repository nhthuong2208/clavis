import type { StoredFsrsCard, StoredRevlog } from "@/lib/srs/scheduler";

/** `write` = Luyện chữ (PLAN §11.4): its own queue on /write, never in the review session. */
export type CardType = "recognize" | "recall" | "cloze" | "chunk" | "listen" | "write";
export type ContextKind = "chunk" | "example" | "dialog_line";

export type WordExtra = {
  han_viet?: string;
  traditional?: string;
  measure_word?: string;
  [key: string]: unknown;
};

/** PLAN §10.4: catalog = HSK word not studied (no cards) · learning · known (knew it before) · ignored. */
export type WordListStatus = "catalog" | "learning" | "known" | "ignored";

export type Word = {
  id: string;
  language: string;
  term: string;
  reading: string | null;
  meaning_vi: string | null;
  pos: string | null;
  level: string | null;
  extra: WordExtra;
  note: string | null;
  tags: string[];
  enriched: boolean;
  status: WordListStatus;
  /** '1'..'6' | '7-9'; null = not on the HSK 3.0 list ("ngoài HSK"). */
  hsk_level: string | null;
  /** Official HSK number 1..11000. */
  hsk_order: number | null;
  created_at: string;
  updated_at: string;
};

export type WordContext = {
  id: string;
  word_id: string;
  kind: ContextKind;
  text: string;
  reading: string | null;
  translation_vi: string | null;
  source: string;
  created_at: string;
};

export type Card = {
  id: string;
  word_id: string;
  card_type: CardType;
  fsrs: StoredFsrsCard;
  due: string;
  suspended: boolean;
};

export type ReviewLogInsert = {
  card_id: string;
  rating: number;
  reviewed_at: string;
  elapsed_days: number;
  scheduled_days: number;
  duration_ms: number;
  state: number;
  revlog: StoredRevlog;
};
