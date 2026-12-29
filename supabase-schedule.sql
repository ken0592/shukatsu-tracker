-- 既存の予定日・種類はそのまま維持します。
alter table public.entries
  add column if not exists event_time time(0),
  add column if not exists additional_events jsonb not null default '[]'::jsonb;
