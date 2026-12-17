-- PLAN §11.4: card type `write` (Luyện chữ: meaning → characters), with its own FSRS schedule.
-- Write cards have their own queue (the Luyện chữ page); the review page never shows them.
alter table public.cards drop constraint if exists cards_card_type_check;
alter table public.cards
  add constraint cards_card_type_check
  check (card_type in ('recognize', 'recall', 'cloze', 'chunk', 'listen', 'write'));

-- Due write cards are read by type, then due date.
create index if not exists cards_type_due_idx on public.cards (card_type, due) where not suspended;
