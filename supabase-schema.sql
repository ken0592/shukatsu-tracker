create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_name text not null,
  industry text not null default '',
  mypage_id text not null default '',
  official_url text not null default '',
  logo_url text not null default '',
  track_type text not null default '本選考',
  status text not null default '気になる',
  deadline date,
  event_date date,
  event_time time(0),
  additional_events jsonb not null default '[]'::jsonb,
  event_type text not null default '面接',
  priority text not null default '未定',
  mypage_url text not null default '',
  es_content text not null default '',
  es_items jsonb not null default '[]'::jsonb,
  interview_notes text not null default '',
  memo text not null default '',
  sort_order double precision,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.entries
  add column if not exists event_time time(0),
  add column if not exists additional_events jsonb not null default '[]'::jsonb,
  add column if not exists industry text not null default '',
  add column if not exists mypage_id text not null default '',
  add column if not exists official_url text not null default '',
  add column if not exists logo_url text not null default '',
  add column if not exists mypage_url text not null default '',
  add column if not exists es_content text not null default '',
  add column if not exists es_items jsonb not null default '[]'::jsonb,
  add column if not exists interview_notes text not null default '',
  add column if not exists memo text not null default '',
  add column if not exists sort_order double precision,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists entries_user_id_created_at_idx
  on public.entries (user_id, created_at desc);

create index if not exists entries_user_id_industry_idx
  on public.entries (user_id, industry);

create index if not exists entries_user_id_sort_order_idx
  on public.entries (user_id, sort_order);

create index if not exists entries_user_id_deleted_at_idx
  on public.entries (user_id, deleted_at);

-- 同じ利用者・企業名・選考区分の同時登録もDB側で止めます。
-- 既存カードに重複がある場合は削除せず、整理後の再実行まで一意制約だけを保留します。
do $$
begin
  if exists (
    select 1
    from public.entries
    group by
      user_id,
      lower(regexp_replace(normalize(company_name, NFKC), '[[:space:]　]+', '', 'g')),
      track_type
    having count(*) > 1
  ) then
    raise warning 'entries に同じ企業・選考区分の重複があるため、一意インデックス作成を保留しました。重複整理後にSQLを再実行してください。';
  else
    execute 'drop index if exists public.entries_user_company_track_unique_idx';
    execute 'create unique index entries_user_company_track_unique_idx '
      || 'on public.entries (user_id, lower(regexp_replace(normalize(company_name, NFKC), ''[[:space:]　]+'', '''', ''g'')), track_type)';
  end if;
end;
$$;

alter table public.entries enable row level security;

drop policy if exists "Users can read own entries" on public.entries;
drop policy if exists "Users can insert own entries" on public.entries;
drop policy if exists "Users can update own entries" on public.entries;
drop policy if exists "Users can delete own entries" on public.entries;

create policy "Users can read own entries"
  on public.entries
  for select
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can insert own entries"
  on public.entries
  for insert
  to authenticated
  with check (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can update own entries"
  on public.entries
  for update
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id)
  with check (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can delete own entries"
  on public.entries
  for delete
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id);

create table if not exists public.es_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'ガクチカ',
  title text not null,
  body text not null default '',
  sort_order double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.es_templates
  add column if not exists sort_order double precision;

create index if not exists es_templates_user_id_updated_at_idx
  on public.es_templates (user_id, updated_at desc);

create index if not exists es_templates_user_id_sort_order_idx
  on public.es_templates (user_id, sort_order);

alter table public.es_templates enable row level security;

drop policy if exists "Users can read own templates" on public.es_templates;
drop policy if exists "Users can insert own templates" on public.es_templates;
drop policy if exists "Users can update own templates" on public.es_templates;
drop policy if exists "Users can delete own templates" on public.es_templates;

create policy "Users can read own templates"
  on public.es_templates
  for select
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can insert own templates"
  on public.es_templates
  for insert
  to authenticated
  with check (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can update own templates"
  on public.es_templates
  for update
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id)
  with check (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can delete own templates"
  on public.es_templates
  for delete
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

-- 企業カードの並び順だけを本人のアカウントに保存します。
-- 同時編集は revision を条件にした更新で検出します。
do $layout$
begin
  if to_regclass('public.company_layouts') is null then
    create table public.company_layouts (
      user_id uuid primary key references auth.users(id) on delete cascade,
      entry_ids uuid[] not null default '{}',
      sort_mode text not null default 'name'
        check (sort_mode in ('name', 'deadline', 'priority', 'updated', 'manual')),
      revision uuid not null default gen_random_uuid()
    );
    alter table public.company_layouts enable row level security;
    revoke all on table public.company_layouts from public, anon, authenticated;
    grant select, insert, update on table public.company_layouts to authenticated;
    create policy "Own company layout" on public.company_layouts
      for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end;
$layout$;

-- 企業カードのピン留めは企業データと分け、アカウントごとに同期します。
-- pinned = false の行も解除状態として残し、古い端末のピンが復活しないようにします。
create table if not exists public.company_pins (
  user_id uuid not null references auth.users(id) on delete cascade,
  company_key text not null,
  pinned boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, company_key)
);

alter table public.company_pins enable row level security;

revoke all on table public.company_pins from anon, authenticated;
grant select, insert, update on table public.company_pins to authenticated;

drop policy if exists "Users can read own company pins" on public.company_pins;
drop policy if exists "Users can insert own company pins" on public.company_pins;
drop policy if exists "Users can update own company pins" on public.company_pins;

create policy "Users can read own company pins"
  on public.company_pins
  for select
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can insert own company pins"
  on public.company_pins
  for insert
  to authenticated
  with check (auth.uid() is not null and auth.uid() = user_id);

create policy "Users can update own company pins"
  on public.company_pins
  for update
  to authenticated
  using (auth.uid() is not null and auth.uid() = user_id)
  with check (auth.uid() is not null and auth.uid() = user_id);

drop trigger if exists company_pins_set_updated_at on public.company_pins;

create trigger company_pins_set_updated_at
  before update on public.company_pins
  for each row
  execute function public.set_updated_at();

drop trigger if exists entries_set_updated_at on public.entries;

create trigger entries_set_updated_at
  before update on public.entries
  for each row
  execute function public.set_updated_at();

drop trigger if exists es_templates_set_updated_at on public.es_templates;

create trigger es_templates_set_updated_at
  before update on public.es_templates
  for each row
  execute function public.set_updated_at();

-- 公開AIの無料枠を利用者ごとに守るため、本文を保存せず回数だけを記録します。
create table if not exists public.ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default ((now() at time zone 'Asia/Tokyo')::date),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, usage_date)
);

alter table public.ai_daily_usage enable row level security;

revoke all on table public.ai_daily_usage from anon, authenticated;

create or replace function public.consume_ai_quota()
returns table (is_allowed boolean, remaining integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  today_jst date := (now() at time zone 'Asia/Tokyo')::date;
  current_count integer;
  daily_limit constant integer := 30;
begin
  if current_user_id is null then
    raise exception 'authentication required';
  end if;

  insert into public.ai_daily_usage (user_id, usage_date, request_count)
  values (current_user_id, today_jst, 1)
  on conflict (user_id, usage_date) do update
    set request_count = public.ai_daily_usage.request_count + 1
    where public.ai_daily_usage.request_count < daily_limit
  returning request_count into current_count;

  if current_count is null then
    return query select false, 0;
  end if;

  return query select true, greatest(0, daily_limit - current_count);
end;
$$;

revoke all on function public.consume_ai_quota() from public, anon;
grant execute on function public.consume_ai_quota() to authenticated;

-- AIの利用枠を一時確保し、正常な応答だけをカウントする。リクエスト本文は記録しない。
begin;
alter table public.ai_daily_usage add column if not exists reservations jsonb not null default '{}'::jsonb;

create or replace function public.manage_ai_quota(operation text, ticket uuid, usage_day date)
returns table (is_allowed boolean, remaining integer)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  uid_now uuid := auth.uid();
  today_jst date := (now() at time zone 'Asia/Tokyo')::date;
  used integer;
  held jsonb;
  allowed boolean := true;
  available integer;
begin
  if uid_now is null or operation is null or operation not in ('check','reserve','commit','release')
    or (operation <> 'check' and ticket is null) or usage_day is null
    or (usage_day <> today_jst and not (usage_day = today_jst - 1 and operation in ('commit','release'))) then
    raise exception 'invalid quota request';
  end if;
  insert into public.ai_daily_usage(user_id,usage_date,request_count)
    values(uid_now,usage_day,0) on conflict do nothing;
  select u.request_count, u.reservations into used, held
    from public.ai_daily_usage u where user_id = uid_now and usage_date = usage_day for update;
  -- サーバーが途中で停止しても2分後に再利用できる。
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into held
    from jsonb_each_text(held) as r(k,v) where v::timestamptz > now() - interval '2 minutes';
  available := greatest(0,30 - used - (select count(*) from jsonb_object_keys(held)));
  if operation = 'reserve' then
    allowed := available > 0 and not (held ? ticket::text);
    if allowed then
      held := held || jsonb_build_object(ticket::text,now());
      available := available - 1;
    end if;
  elsif operation in ('commit','release') then
    allowed := held ? ticket::text;
    if allowed then
      held := held - ticket::text;
      if operation = 'commit' and used < 30 then
        used := used + 1;
      elsif operation = 'commit' then
        allowed := false;
      else
        available := least(30 - used,available + 1);
      end if;
    end if;
  end if;
  update public.ai_daily_usage set request_count = used, reservations = held
    where user_id = uid_now and usage_date = usage_day;
  return query select allowed, greatest(0,available);
end;
$$;

revoke all on function public.manage_ai_quota(text,uuid,date) from public, anon;
grant execute on function public.manage_ai_quota(text,uuid,date) to authenticated;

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
