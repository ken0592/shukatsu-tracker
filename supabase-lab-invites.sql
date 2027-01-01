-- room、seniors、bulk、admin の後に適用します。旧SQL再実行後も最後に再適用してください。
begin;
create table if not exists lab_private.invites (
  id uuid primary key default gen_random_uuid(),
  issuer_id uuid not null references auth.users(id) on delete cascade deferrable initially deferred,
  token_hash bytea not null unique,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  used_at timestamptz, -- 旧版で使用済みの招待は再び有効にしない
  revoked_at timestamptz,
  check (expires_at > created_at)
);
-- 参加者のIDは記録せず、発行者に知らせる参加件数だけを保持します。
alter table lab_private.invites
  add column if not exists join_count integer not null default 0 check (join_count >= 0);
create index if not exists lab_invites_issuer_date_idx on lab_private.invites(issuer_id, created_at);
alter table lab_private.invites enable row level security;
revoke all on table lab_private.invites from public, anon, authenticated;

-- 既存の退出・ブロック・コード変更経路にも失効を適用します。
create or replace function lab_private.invalidate_issuer_invites()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare issuer uuid;
begin
  if tg_op = 'DELETE' then issuer := old.user_id;
  elsif new.blocked and not old.blocked then issuer := new.user_id;
  else return new;
  end if;
  perform lab_private.membership_lock();
  update lab_private.invites set revoked_at = clock_timestamp()
    where issuer_id = issuer and used_at is null and revoked_at is null;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$fn$;
drop trigger if exists lab_invalidate_issuer_invites on lab_private.members;
create trigger lab_invalidate_issuer_invites after delete or update of blocked on lab_private.members
  for each row execute function lab_private.invalidate_issuer_invites();

create or replace function lab_private.invalidate_code_invites()
returns trigger language plpgsql security definer set search_path = '' as $fn$
begin
  if tg_op = 'UPDATE' then
    if old.code_hash is not distinct from new.code_hash then return new; end if;
  end if;
  perform lab_private.membership_lock();
  update lab_private.invites set revoked_at = clock_timestamp()
    where used_at is null and revoked_at is null;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$fn$;
drop trigger if exists lab_invalidate_code_invites on lab_private.settings;
create trigger lab_invalidate_code_invites after delete or update of code_hash on lab_private.settings
  for each row execute function lab_private.invalidate_code_invites();

create or replace function public.lab_issue_invite()
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  token text;
  invite_id uuid;
  expiry timestamptz;
begin
  perform lab_private.membership_lock();
  if who is null or not exists (select 1 from lab_private.members where user_id = who and not blocked) then
    raise exception 'lab_membership_required' using errcode = '42501';
  end if;
  -- 履歴を24時間保持して発行制限に使います。
  delete from lab_private.invites where created_at < clock_timestamp() - interval '1 day';
  if (select count(*) from lab_private.invites where issuer_id = who
    and created_at > clock_timestamp() - interval '1 hour') >= 5
    or (select count(*) from lab_private.invites where issuer_id = who
      and created_at > clock_timestamp() - interval '1 day') >= 20 then
    raise exception 'lab_invite_limit';
  end if;
  update lab_private.invites set revoked_at = clock_timestamp()
    where issuer_id = who and used_at is null and revoked_at is null;
  token := encode(extensions.gen_random_bytes(16), 'hex');
  expiry := clock_timestamp() + interval '10 minutes';
  insert into lab_private.invites(issuer_id, token_hash, expires_at)
    values (who, extensions.digest(token, 'sha256'), expiry) returning id into invite_id;
  return jsonb_build_object('id', invite_id, 'token', token, 'expires_at', expiry, 'join_count', 0);
end
$fn$;

create or replace function public.lab_invite_status(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $fn$
  select coalesce((select jsonb_build_object('state', case
    when used_at is not null then 'used'
    when revoked_at is not null and revoked_at < expires_at then 'revoked'
    when expires_at <= clock_timestamp() then 'expired'
    when revoked_at is not null then 'revoked'
    else 'active' end, 'join_count', join_count)
    from lab_private.invites where id = p_id and issuer_id = lab_private.active_user()),
    jsonb_build_object('state', 'none', 'join_count', 0))
$fn$;

-- キャッシュに旧版が残っている端末向けの戻り値は維持します。
create or replace function public.lab_invite_state(p_id uuid)
returns text language sql stable security definer set search_path = '' as $fn$
  select public.lab_invite_status(p_id)->>'state'
$fn$;

create or replace function public.lab_revoke_invite(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $fn$
begin
  perform lab_private.membership_lock();
  update lab_private.invites set revoked_at = clock_timestamp()
    where id = p_id and issuer_id = lab_private.active_user()
      and used_at is null and revoked_at is null and expires_at > clock_timestamp();
  return found;
end
$fn$;

create or replace function public.lab_accept_invite(p_token text, p_code text)
returns text language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  access_state text;
  hits lab_private.attempts%rowtype;
  verifier text;
  invitation lab_private.invites%rowtype;
begin
  if who is null then return 'blocked'; end if;
  -- 発行・失効・会員変更・参加を直列化します。
  perform lab_private.membership_lock();
  -- 有効な招待を持つ場合だけ共通コードを照合します。
  if p_token is null or p_token !~* '^[0-9a-f]{32}$' then return 'expired'; end if;
  select * into invitation from lab_private.invites
    where token_hash = extensions.digest(lower(p_token), 'sha256') for update;
  if not found then return 'expired'; end if;
  if invitation.used_at is not null or invitation.revoked_at is not null
    or invitation.expires_at <= clock_timestamp()
    or not exists (select 1 from lab_private.members where user_id = invitation.issuer_id and not blocked) then
    return 'expired';
  end if;
  access_state := public.lab_access();
  if access_state = 'blocked' then return 'blocked'; end if;
  if access_state in ('admin','member') then return 'member'; end if;
  -- pending でも共通コードの照合と失敗回数制限を省略しません。
  insert into lab_private.attempts(user_id) values (who) on conflict do nothing;
  select * into hits from lab_private.attempts where user_id = who for update;
  if hits.window_start <= now() - interval '10 minutes' then
    update lab_private.attempts set window_start = now(), failures = 0 where user_id = who;
  elsif hits.failures >= 5 then return 'limited';
  end if;
  select code_hash into verifier from lab_private.settings where singleton;
  if verifier is null then return 'invalid'; end if;
  if p_code is null or octet_length(p_code) not between 1 and 72 then
    update lab_private.attempts set failures = failures + 1 where user_id = who;
    return 'invalid';
  end if;
  if extensions.crypt(p_code, verifier) is distinct from verifier then
    update lab_private.attempts set failures = failures + 1 where user_id = who;
    return 'invalid';
  end if;
  -- 照合中の期限切れを再確認します。参加しても期限や失効状態は変えません。
  update lab_private.invites set join_count = join_count + 1
    where id = invitation.id and expires_at > clock_timestamp()
      and revoked_at is null and used_at is null;
  if not found then return 'expired'; end if;
  insert into lab_private.members(user_id) values (who);
  delete from lab_private.join_requests where user_id = who;
  delete from lab_private.attempts where user_id = who;
  return 'joined';
end
$fn$;

revoke all on function lab_private.invalidate_issuer_invites(), lab_private.invalidate_code_invites()
  from public, anon, authenticated;
revoke all on function public.lab_issue_invite(), public.lab_invite_status(uuid), public.lab_invite_state(uuid),
  public.lab_revoke_invite(uuid), public.lab_accept_invite(text,text) from public, anon, authenticated;
grant execute on function public.lab_issue_invite(), public.lab_invite_status(uuid), public.lab_invite_state(uuid),
  public.lab_revoke_invite(uuid), public.lab_accept_invite(text,text) to authenticated;
commit;
