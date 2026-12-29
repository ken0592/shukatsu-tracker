begin;
-- 個人の履歴・絞り込み条件・ESの下書き。削除も版番号を残して同期する。
create table if not exists public.personal_sync (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null,
  version integer not null default 1 check (version > 0),
  payload jsonb check (payload is null or jsonb_typeof(payload) = 'object'),
  primary key (user_id, item_key)
);

-- 履歴・下書きと同じ本人専用テーブルに、利用頻度の集計も保存できるようにする。
alter table public.personal_sync
  drop constraint if exists personal_sync_item_key_check,
  add constraint personal_sync_item_key_check check (
    item_key in ('quick', 'usage') or item_key ~ '^(entry|detail):[a-zA-Z0-9_-]{1,120}$'
  );

alter table public.personal_sync enable row level security;
revoke all on table public.personal_sync from public, anon, authenticated;
grant select, insert, update on table public.personal_sync to authenticated;

drop policy if exists "Read own personal sync" on public.personal_sync;
drop policy if exists "Create own personal sync" on public.personal_sync;
drop policy if exists "Update own personal sync" on public.personal_sync;

create policy "Read own personal sync" on public.personal_sync
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own personal sync" on public.personal_sync
  for insert to authenticated with check ((select auth.uid()) = user_id and version = 1);
create policy "Update own personal sync" on public.personal_sync
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
commit;
