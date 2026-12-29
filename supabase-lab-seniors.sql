-- supabase-lab-room.sql の後に実行してください。
-- 旧マイグレーションを再実行した場合も、このファイルを続けて実行してください。
begin;

alter table lab_private.posts
  add column if not exists senior_listed boolean not null default false;

-- コードは投稿者 ID から生成しません。退室しても同じコードを保持します。
create table if not exists lab_private.senior_codes (
  user_id uuid primary key references auth.users(id) on delete cascade deferrable initially deferred,
  code text not null unique check (code ~ '^[0-9A-F]{10}$')
);
alter table lab_private.senior_codes
  alter constraint senior_codes_user_id_fkey deferrable initially deferred;
alter table lab_private.senior_codes enable row level security;
revoke all on table lab_private.senior_codes from public, anon, authenticated;

create or replace function public.lab_set_listing(p_id uuid, p_listed boolean)
returns boolean language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  candidate text;
  attempt integer;
begin
  if who is null or p_listed is null then return false; end if;
  -- 参加資格と投稿の所有を両方確認します。
  perform 1 from lab_private.members where user_id = who and not blocked for update;
  if not found then return false; end if;
  perform 1 from lab_private.posts where id = p_id and author_id = who for update;
  if not found then return false; end if;
  if p_listed and not exists (select 1 from lab_private.senior_codes where user_id = who) then
    for attempt in 1..10 loop
      candidate := upper(encode(extensions.gen_random_bytes(5), 'hex'));
      begin
        insert into lab_private.senior_codes(user_id, code) values (who, candidate)
          on conflict (user_id) do nothing;
        exit;
      exception when unique_violation then
        if attempt = 10 then raise; end if;
      end;
    end loop;
  end if;
  update lab_private.posts set senior_listed = p_listed where id = p_id and author_id = who;
  return found;
end
$fn$;

-- 投稿と同意を一つのトランザクションで処理します。
create or replace function public.lab_post_listed(
  p_company text, p_year integer, p_track text, p_stage text, p_note text
) returns uuid language plpgsql security definer set search_path = '' as $fn$
declare
  new_post uuid;
begin
  new_post := public.lab_post(p_company, p_year, p_track, p_stage, p_note);
  if not public.lab_set_listing(new_post, true) then
    raise exception 'lab_listing_failed';
  end if;
  return new_post;
end
$fn$;

-- ナビゲーション表示用。投稿や参加人数を取得せず本人の参加状態だけを返します。
create or replace function public.lab_is_member()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select exists (
    select 1 from lab_private.members
    where user_id = lab_private.active_user() and not blocked
  )
$fn$;

-- 未同意の投稿では senior_code キー自体を省略します。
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
    'posts', (select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', p.id, 'company', p.company, 'year', p.year, 'track', p.track, 'stage', p.stage,
        'note', p.note, 'mine', coalesce(p.author_id = who, false)
      ) || case when p.senior_listed and s.code is not null
        then jsonb_build_object('senior_code', s.code) else '{}'::jsonb end
      order by p.year desc nulls last, p.created_at desc
    ), '[]'::jsonb)
    from lab_private.posts p
    left join lab_private.senior_codes s on p.senior_listed and s.user_id = p.author_id)
  );
end
$fn$;

revoke all on function public.lab_is_member(), public.lab_set_listing(uuid, boolean),
  public.lab_post_listed(text, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.lab_is_member(), public.lab_set_listing(uuid, boolean),
  public.lab_post_listed(text, integer, text, text, text) to authenticated;
commit;
