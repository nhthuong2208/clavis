-- Phase 7 (PLAN §10.3): built-in HSK 3.0 (2025 syllabus) word list.
-- Additive only: existing words stay `learning`; `pnpm seed:hsk` fills hsk_level / hsk_order
-- for words on the list and inserts the rest as `catalog` (no cards).

alter table public.words
  add column status text not null default 'learning'
    check (status in ('catalog', 'learning', 'known', 'ignored'));
alter table public.words add column hsk_level text
  check (hsk_level in ('1', '2', '3', '4', '5', '6', '7-9'));   -- null = not on the HSK list
alter table public.words add column hsk_order int
  check (hsk_order between 1 and 11000);                         -- official number

create index words_status_idx on public.words (status);
create index words_hsk_idx on public.words (hsk_level, hsk_order);
-- Roadmap: next catalog words in official order.
create index words_catalog_order_idx on public.words (hsk_order) where status = 'catalog';
