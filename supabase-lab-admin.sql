-- room、seniors、bulk の後に適用します。旧SQLを再実行した場合も最後に再適用してください。
-- 初回適用時は同一トランザクション内で、管理者の auth.users.id を members に登録してください。
begin;
lock table lab_private.members in access exclusive mode;

create table if not exists lab_private.join_requests (
  user_id uuid primary key references auth.users(id) on delete cascade deferrable initially deferred,
  requested_at timestamptz not null default now()
);
alter table lab_private.join_requests enable row level security;
revoke all on table lab_private.join_requests from public, anon, authenticated;

-- 列の追加時だけ既存の参加者を再承認に移します。ブロックと投稿は維持します。
do $migration$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'lab_private'
    and table_name = 'members' and column_name = 'is_admin') then
    alter table lab_private.members add column is_admin boolean not null default false;
    insert into lab_private.join_requests(user_id)
      select user_id from lab_private.members where not blocked on conflict do nothing;
    delete from lab_private.members where not blocked;
  end if;
end
$migration$;
alter table lab_private.members drop constraint if exists lab_admin_not_blocked;
alter table lab_private.members add constraint lab_admin_not_blocked check (not (is_admin and blocked));

-- 参加、承認、退出、コード変更を同じトランザクションロックで直列化します。
create or replace function lab_private.membership_lock()
returns void language sql volatile set search_path = '' as $fn$
  select pg_catalog.pg_advisory_xact_lock(1740392151, 1)
$fn$;

create or replace function public.lab_access()
returns text language sql stable security definer set search_path = '' as $fn$
  select coalesce(
    (select case when blocked then 'blocked' when is_admin then 'admin' else 'member' end
      from lab_private.members where user_id = lab_private.active_user()),
    (select 'pending' from lab_private.join_requests where user_id = lab_private.active_user()),
    'none')
$fn$;

create or replace function public.lab_join(p_code text)
returns text language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  access_state text;
  hits lab_private.attempts%rowtype;
  verifier text;
begin
  if who is null then return 'blocked'; end if;
  -- コード照合は並行可能です。承認とコード変更は排他ロックを使います。
  perform pg_catalog.pg_advisory_xact_lock_shared(1740392151, 1);
  access_state := public.lab_access();
  if access_state = 'blocked' then return 'blocked'; end if;
  if access_state in ('admin','member') then return 'joined'; end if;
  if access_state = 'pending' then return 'pending'; end if;
  insert into lab_private.attempts(user_id) values (who) on conflict do nothing;
  select * into hits from lab_private.attempts where user_id = who for update;
  if hits.window_start <= now() - interval '10 minutes' then
    update lab_private.attempts set window_start = now(), failures = 0 where user_id = who;
  elsif hits.failures >= 5 then return 'limited';
  end if;
  select code_hash into verifier from lab_private.settings where singleton;
  if verifier is null then return 'unavailable'; end if;
  if p_code is null or octet_length(p_code) not between 1 and 72 then
    update lab_private.attempts set failures = failures + 1 where user_id = who;
    return 'invalid';
  end if;
  if extensions.crypt(p_code, verifier) is distinct from verifier then
    update lab_private.attempts set failures = failures + 1 where user_id = who;
    return 'invalid';
  end if;
  insert into lab_private.join_requests(user_id) values (who) on conflict do nothing;
  delete from lab_private.attempts where user_id = who;
  return 'pending';
end
$fn$;

create or replace function public.lab_leave()
returns boolean language plpgsql security definer set search_path = '' as $fn$
declare who uuid := lab_private.active_user(); access_state text;
begin
  if who is null then return false; end if;
  perform lab_private.membership_lock();
  access_state := public.lab_access();
  if access_state = 'member' then
    delete from lab_private.members where user_id = who and not blocked and not is_admin;
    return found;
  elsif access_state = 'pending' then
    delete from lab_private.join_requests where user_id = who;
    return found;
  end if;
  return false;
end
$fn$;

create or replace function lab_private.require_admin()
returns uuid language plpgsql stable security definer set search_path = '' as $fn$
declare who uuid := lab_private.active_user();
begin
  if who is null or not exists (select 1 from lab_private.members
    where user_id = who and is_admin and not blocked) then
    raise exception 'lab_admin_required' using errcode = '42501';
  end if;
  return who;
end
$fn$;

create or replace function public.lab_admin_members()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform lab_private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', x.user_id, 'email', u.email, 'state', x.state
  ) order by x.state, u.email), '[]'::jsonb)
  from (
    select user_id, case when blocked then 'blocked' when is_admin then 'admin' else 'member' end as state
      from lab_private.members
    union all
    select r.user_id, 'pending' from lab_private.join_requests r
      where not exists (select 1 from lab_private.members m where m.user_id = r.user_id)
  ) x join auth.users u on u.id = x.user_id);
end
$fn$;

create or replace function public.lab_admin_decide(p_user uuid, p_action text)
returns boolean language plpgsql security definer set search_path = '' as $fn$
declare who uuid; target lab_private.members%rowtype;
begin
  perform lab_private.membership_lock();
  who := lab_private.require_admin();
  if p_user is null or p_user = who or p_action is null then return false; end if;
  select * into target from lab_private.members where user_id = p_user for update;
  if found and target.is_admin then return false; end if;
  if p_action = 'approve' then
    if target.user_id is not null then return false; end if;
    delete from lab_private.join_requests where user_id = p_user;
    if not found then return false; end if;
    insert into lab_private.members(user_id) values (p_user);
  elsif p_action = 'reject' then
    delete from lab_private.join_requests where user_id = p_user;
    return found;
  elsif p_action = 'block' then
    if target.user_id is not null then
      if target.blocked then return false; end if;
      update lab_private.members set blocked = true where user_id = p_user;
    else
      delete from lab_private.join_requests where user_id = p_user;
      if not found then return false; end if;
      insert into lab_private.members(user_id, blocked) values (p_user, true);
    end if;
    delete from lab_private.join_requests where user_id = p_user;
  elsif p_action = 'unblock' then
    delete from lab_private.members where user_id = p_user and blocked and not is_admin;
    if not found then return false; end if;
    delete from lab_private.join_requests where user_id = p_user;
  else return false;
  end if;
  return true;
end
$fn$;

create or replace function public.lab_rotate_code(p_code text)
returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
  perform lab_private.membership_lock();
  perform lab_private.require_admin();
  if p_code is null or octet_length(p_code) <> char_length(p_code)
    or p_code !~ '^[!-~]{12,64}$' then return false; end if;
  insert into lab_private.settings(singleton, code_hash)
    values (true, extensions.crypt(p_code, extensions.gen_salt('bf', 11)))
    on conflict (singleton) do update set code_hash = excluded.code_hash;
  delete from lab_private.join_requests;
  return true;
end
$fn$;

-- 閲覧用の投稿形式を共通化し、投稿者 ID は返しません。
create or replace function lab_private.post_json(p lab_private.posts, viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $fn$
  select jsonb_build_object('id', p.id, 'company', p.company, 'year', p.year,
    'track', p.track, 'stage', p.stage, 'note', p.note, 'mine', coalesce(p.author_id = viewer, false))
    || case when p.senior_listed and s.code is not null
       then jsonb_build_object('senior_code', s.code) else '{}'::jsonb end
    || case when p.application_status is not null
       then jsonb_build_object('status', p.application_status) else '{}'::jsonb end
  from (select 1) dummy left join lab_private.senior_codes s on p.senior_listed and s.user_id = p.author_id
$fn$;

create or replace function public.lab_room()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare who uuid := lab_private.active_user(); access_state text := public.lab_access();
begin
  if access_state not in ('admin','member') then
    return jsonb_build_object('member', false, 'access', access_state);
  end if;
  return jsonb_build_object('member', true, 'admin', access_state = 'admin',
    'member_count', (select count(*) from lab_private.members where not blocked),
    'posts', (select coalesce(jsonb_agg(lab_private.post_json(p, who)
      order by p.year desc nulls last, p.created_at desc), '[]'::jsonb) from lab_private.posts p));
end
$fn$;

create or replace function public.lab_my_posts()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare who uuid := lab_private.active_user();
begin
  if who is null then raise exception 'lab_auth_required' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(lab_private.post_json(p, who)
    order by p.year desc nulls last, p.created_at desc), '[]'::jsonb)
    from lab_private.posts p where p.author_id = who);
end
$fn$;

create or replace function public.lab_delete_posts(p_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $fn$
declare who uuid := lab_private.active_user(); affected integer;
begin
  if who is null then raise exception 'lab_auth_required' using errcode = '42501'; end if;
  perform 1 from lab_private.members where user_id = who for update;
  delete from lab_private.posts where author_id = who and id = any(p_ids);
  get diagnostics affected = row_count;
  return affected;
end
$fn$;

create or replace function public.lab_update_sharing(
  p_ids uuid[], p_hide_year boolean, p_hide_result boolean, p_unlist boolean
) returns integer language plpgsql security definer set search_path = '' as $fn$
declare who uuid := lab_private.active_user(); affected integer;
begin
  if who is null then raise exception 'lab_auth_required' using errcode = '42501'; end if;
  if p_ids is null or p_hide_year is null or p_hide_result is null or p_unlist is null then
    raise exception 'lab_share_invalid';
  end if;
  perform 1 from lab_private.members where user_id = who for update;
  perform 1 from lab_private.posts where author_id = who order by id for update;
  if p_hide_year and exists (
    select 1 from lab_private.posts p where p.author_id = who
      and (p.year is null or p.id = any(p_ids))
    group by lab_private.company_share_key(p.company), p.track
    having count(*) > 1 and bool_or(p.year is not null and p.id = any(p_ids))
  ) then raise exception 'lab_year_conflict'; end if;
  update lab_private.posts set
    year = case when p_hide_year then null else year end,
    stage = case when p_hide_result then '非公開' else stage end,
    application_status = case when p_hide_result and application_status is not null
      then '非公開' else application_status end,
    senior_listed = case when p_unlist then false else senior_listed end
    where author_id = who and id = any(p_ids);
  get diagnostics affected = row_count;
  return affected;
exception when unique_violation then raise exception 'lab_year_conflict';
end
$fn$;

revoke all on all functions in schema lab_private from public, anon, authenticated;
revoke all on function public.lab_access(), public.lab_join(text), public.lab_leave(),
  public.lab_admin_members(), public.lab_admin_decide(uuid,text), public.lab_rotate_code(text),
  public.lab_room(), public.lab_my_posts(), public.lab_delete_posts(uuid[]),
  public.lab_update_sharing(uuid[],boolean,boolean,boolean) from public, anon, authenticated;
grant execute on function public.lab_access(), public.lab_join(text), public.lab_leave(),
  public.lab_admin_members(), public.lab_admin_decide(uuid,text), public.lab_rotate_code(text),
  public.lab_room(), public.lab_my_posts(), public.lab_delete_posts(uuid[]),
  public.lab_update_sharing(uuid[],boolean,boolean,boolean) to authenticated;
commit;
