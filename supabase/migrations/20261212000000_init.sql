-- CLAVIS — initial schema (PLAN.md §3) + Row Level Security.
--
-- Access model: single owner. Only the user whose JWT email matches a row in
-- private.app_owner can read/write anything. After running this migration, run once:
--   insert into private.app_owner (email) values (lower('you@example.com'));
-- using the same address as APP_OWNER_EMAIL.

-- ---------------------------------------------------------------------------
-- Owner check (private schema: not exposed through the Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;

create table private.app_owner (
  email text primary key check (email = lower(email))
);

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.app_owner o
    where o.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on function private.is_owner() from public;
grant execute on function private.is_owner() to authenticated;

-- Keeps updated_at current on UPDATE.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Vocabulary (central store). Language-specific fields live in `extra`.
create table public.words (
  id uuid primary key default gen_random_uuid(),
  language text not null default 'zh',
  term text not null,                 -- normalised simplified Chinese
  reading text,                       -- pinyin with tone marks
  meaning_vi text,
  pos text,
  level text,                         -- 'HSK4' ...
  extra jsonb not null default '{}',  -- { han_viet, traditional, measure_word, ... }
  note text,
  tags text[] not null default '{}',
  enriched boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (language, term)
);
create index words_created_at_idx on public.words (created_at desc);
create trigger words_set_updated_at
  before update on public.words
  for each row execute function private.set_updated_at();

-- Chunks, example sentences and dialog lines attached to a word.
create table public.contexts (
  id uuid primary key default gen_random_uuid(),
  word_id uuid references public.words (id) on delete cascade,
  kind text check (kind in ('chunk', 'example', 'dialog_line')),
  text text not null,
  reading text,
  translation_vi text,
  source text default 'ai',           -- 'ai' | 'user' | 'import'
  created_at timestamptz not null default now()
);
create index contexts_word_id_idx on public.contexts (word_id);

-- Review cards (one word → several card types).
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  word_id uuid references public.words (id) on delete cascade,
  card_type text check (card_type in ('recognize', 'recall', 'cloze', 'chunk', 'listen')),
  fsrs jsonb not null,                -- ts-fsrs card state
  due timestamptz not null,           -- denormalised for fast queue queries
  suspended boolean not null default false,
  unique (word_id, card_type)
);
create index cards_due_idx on public.cards (due) where not suspended;

-- Review history (stats; later used to optimise FSRS parameters).
create table public.review_logs (
  id bigserial primary key,
  card_id uuid references public.cards (id) on delete cascade,
  rating smallint check (rating between 1 and 4),  -- 1 Again, 2 Hard, 3 Good, 4 Easy
  reviewed_at timestamptz not null default now(),
  elapsed_days real,
  scheduled_days real,
  duration_ms int
);
create index review_logs_card_id_idx on public.review_logs (card_id);
create index review_logs_reviewed_at_idx on public.review_logs (reviewed_at desc);

-- Import sources (original images/PDFs in Storage).
create table public.sources (
  id uuid primary key default gen_random_uuid(),
  kind text check (kind in ('manual', 'image', 'pdf', 'csv')),
  label text,                         -- "Bài 12 – HSK4"
  file_path text,                     -- path inside the `sources` Storage bucket
  created_at timestamptz not null default now()
);

create table public.word_sources (
  word_id uuid references public.words (id) on delete cascade,
  source_id uuid references public.sources (id) on delete cascade,
  primary key (word_id, source_id)
);
create index word_sources_source_id_idx on public.word_sources (source_id);

-- Saved context notes (compare lessons, dialogs, drills).
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  kind text check (kind in ('compare', 'dialog', 'drill')),
  title text,
  payload jsonb,
  created_at timestamptz not null default now()
);

create table public.settings (
  key text primary key,
  value jsonb
);

create table public.ai_usage (
  id bigserial primary key,
  task text,
  provider text,
  model text,
  input_tokens int,
  output_tokens int,
  ms int,
  created_at timestamptz not null default now()
);
create index ai_usage_created_at_idx on public.ai_usage (created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security: owner only, on every table
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'words', 'contexts', 'cards', 'review_logs', 'sources',
    'word_sources', 'notes', 'settings', 'ai_usage'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format(
      'create policy owner_all on public.%I for all to authenticated
         using ((select private.is_owner()))
         with check ((select private.is_owner()))',
      t
    );
  end loop;
end;
$$;

revoke all on all sequences in schema public from anon;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for original images/PDFs (used from Phase 4)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('sources', 'sources', false)
on conflict (id) do nothing;

create policy sources_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'sources' and (select private.is_owner()));
create policy sources_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'sources' and (select private.is_owner()));
create policy sources_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'sources' and (select private.is_owner()))
  with check (bucket_id = 'sources' and (select private.is_owner()));
create policy sources_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'sources' and (select private.is_owner()));
