-- 研究室の部屋は個人の就活管理とは別の参加制です。
-- 参加コードのハッシュは管理者が非公開で設定します。再実行しても上書きしません。
begin;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists lab_private;
revoke all on schema lab_private from public, anon, authenticated;

create table if not exists lab_private.settings (
  singleton boolean primary key default true check (singleton),
  code_hash text not null
);
create table if not exists lab_private.members (
  user_id uuid primary key references auth.users(id) on delete cascade deferrable initially deferred,
  blocked boolean not null default false
);
create table if not exists lab_private.attempts (
  user_id uuid primary key references auth.users(id) on delete cascade deferrable initially deferred,
  window_start timestamptz not null default now(),
  failures integer not null default 0
);
create table if not exists lab_private.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null deferrable initially deferred,
  company text not null check (char_length(company) between 1 and 80),
  year integer check (year between 2000 and 2100),
  track text not null check (track in ('本選考','早期選考','夏インターン','秋インターン','冬インターン','インターン','その他')),
  stage text not null check (stage in ('非公開','応募・ES','筆記・適性検査','面接','最終面接','インターン参加','内定')),
  note text not null default '' check (char_length(note) <= 600),
  created_at timestamptz not null default now()
);
create index if not exists lab_posts_author_idx on lab_private.posts(author_id, created_at);
alter table lab_private.settings enable row level security;
alter table lab_private.members enable row level security;
alter table lab_private.attempts enable row level security;
alter table lab_private.posts enable row level security;
revoke all on all tables in schema lab_private from public, anon, authenticated;

create or replace function lab_private.active_user()
returns uuid language sql stable security definer set search_path = '' as $fn$
  select case when coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'true' then auth.uid() end
$fn$;

-- 試行制限はアカウントごとにロックして更新。失敗時も例外を投げず記録を残します。
create or replace function public.lab_join(p_code text)
returns text language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  denied boolean;
  hits lab_private.attempts%rowtype;
  verifier text;
begin
  if who is null then return 'blocked'; end if;
  select blocked into denied from lab_private.members where user_id = who;
  if found then return case when denied then 'blocked' else 'joined' end; end if;
  insert into lab_private.attempts(user_id) values (who) on conflict do nothing;
  select * into hits from lab_private.attempts where user_id = who for update;
  if hits.window_start <= now() - interval '10 minutes' then
    update lab_private.attempts set window_start = now(), failures = 0 where user_id = who;
  elsif hits.failures >= 5 then
    return 'limited';
  end if;
  select code_hash into verifier from lab_private.settings where singleton;
  if verifier is null then return 'unavailable'; end if;
  if p_code is null or octet_length(p_code) not between 1 and 72
    or extensions.crypt(p_code, verifier) is distinct from verifier then
    update lab_private.attempts set failures = failures + 1 where user_id = who;
    return 'invalid';
  end if;
  insert into lab_private.members(user_id) values (who) on conflict do nothing;
  delete from lab_private.attempts where user_id = who;
  return case when exists (select 1 from lab_private.members where user_id = who and not blocked)
    then 'joined' else 'blocked' end;
end
$fn$;

-- 投稿者のIDや作成時刻をクライアントに渡さない。個人用テーブルは参照しない。
create or replace function public.lab_room()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
begin
  if who is null or not exists (select 1 from lab_private.members where user_id = who and not blocked) then
    return jsonb_build_object('member', false);
  end if;
  return jsonb_build_object(
    'member', true,
    'member_count', (select count(*) from lab_private.members where not blocked),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'company', company, 'year', year, 'track', track, 'stage', stage,
      'note', note, 'mine', coalesce(author_id = who, false)
    ) order by year desc nulls last, created_at desc), '[]'::jsonb) from lab_private.posts)
  );
end
$fn$;

create or replace function public.lab_post(
  p_company text, p_year integer, p_track text, p_stage text, p_note text
) returns uuid language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  normalized text;
  new_post uuid;
begin
  perform 1 from lab_private.members where user_id = who and not blocked for update;
  if not found then raise exception 'lab_membership_required' using errcode = '42501'; end if;
  p_company := btrim(p_company);
  p_note := btrim(coalesce(p_note, ''));
  if p_company is null or p_company !~ '[^[:space:]]' or char_length(p_company) > 80
    or p_company ~ '[[:cntrl:]]' or char_length(p_note) > 600 then
    raise exception 'lab_invalid_post';
  end if;
  normalized := normalize(p_company || E'\n' || p_note, NFKC);
  if normalized ~* $pattern$(https?://|www\.|[a-z0-9][a-z0-9.-]*\.(com|net|org|jp|co|io|me|info|biz|dev|app)([^a-z0-9]|$)|[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+)$pattern$
    or normalized ~ $pattern$(\+81([[:space:]()-]*[0-9]){9}|0[0-9][0-9[:space:]()ー-]{7,14}[0-9])$pattern$
    or normalized ~* $pattern$(id|メールアドレス|電話番号|連絡先)[[:space:]]*[:=][[:space:]]*[^[:space:]]$pattern$
    or normalized ~* $pattern$(login[[:space:]]*id|user[[:space:]]*id|my[[:space:]]*page[[:space:]]*id|line[[:space:]]*id|ログイン[[:space:]]*id|マイページ[[:space:]]*id|メールアドレス|電話番号|連絡先)[[:space:]]+[^[:space:]]$pattern$ then
    raise exception 'lab_contact';
  end if;
  if (select count(*) from lab_private.posts where author_id = who and created_at > now() - interval '1 day') >= 30 then
    raise exception 'lab_post_limit';
  end if;
  insert into lab_private.posts(author_id, company, year, track, stage, note)
    values (who, p_company, p_year, p_track, p_stage, p_note) returning id into new_post;
  return new_post;
end
$fn$;

create or replace function public.lab_delete(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
  delete from lab_private.posts where id = p_id and author_id = lab_private.active_user();
  return found;
end
$fn$;

create or replace function public.lab_leave()
returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
  delete from lab_private.members where user_id = lab_private.active_user() and not blocked;
  return found;
end
$fn$;

revoke all on all functions in schema lab_private from public, anon, authenticated;
revoke all on function public.lab_join(text), public.lab_room(), public.lab_leave(),
  public.lab_post(text,integer,text,text,text), public.lab_delete(uuid) from public, anon, authenticated;
grant execute on function public.lab_join(text), public.lab_room(), public.lab_leave(),
  public.lab_post(text,integer,text,text,text), public.lab_delete(uuid) to authenticated;
commit;
