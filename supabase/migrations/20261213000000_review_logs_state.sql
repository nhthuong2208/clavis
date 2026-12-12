-- Phase 2: keep the FSRS state the card was in *before* the review (0 = New),
-- used to count "new words introduced today", plus the full ts-fsrs revlog
-- for parameter optimisation later (Phase 6).
alter table public.review_logs
  add column state smallint check (state between 0 and 3),
  add column revlog jsonb;

-- Tag filter in the library.
create index words_tags_idx on public.words using gin (tags);
