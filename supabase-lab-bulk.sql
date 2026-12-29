-- supabase-lab-room.sql、supabase-lab-seniors.sql の後に適用してください。
-- 旧SQLを再実行した場合は seniors、bulk の順に再適用してください。
begin;

alter table lab_private.posts add column if not exists application_status text;
alter table lab_private.posts
  drop constraint if exists lab_posts_application_status_check,
  add constraint lab_posts_application_status_check check (
    application_status is null or application_status in ('気になる','応募済み','選考中','採用','不採用','辞退','非公開')
  );

create or replace function lab_private.company_share_key(value text)
returns text language sql immutable strict set search_path = '' as $fn$
  select regexp_replace(lower(normalize(value, NFKC)), '[[:space:]]+', '', 'g')
$fn$;
revoke all on function lab_private.company_share_key(text) from public, anon, authenticated;

-- 手動投稿は対象外です。年度なしは 0 と同じキーで扱います。
create unique index if not exists lab_posts_bulk_identity_idx
  on lab_private.posts(author_id, lab_private.company_share_key(company), track, coalesce(year, 0))
  where application_status is not null;
create index if not exists lab_posts_bulk_author_date_idx
  on lab_private.posts(author_id, created_at) where application_status is not null;

-- 手動投稿の30件上限は手動投稿だけに適用します。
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
  if (select count(*) from lab_private.posts where author_id = who and application_status is null
    and created_at > now() - interval '1 day') >= 30 then
    raise exception 'lab_post_limit';
  end if;
  insert into lab_private.posts(author_id, company, year, track, stage, note)
    values (who, p_company, p_year, p_track, p_stage, p_note) returning id into new_post;
  return new_post;
end
$fn$;

-- 各行の検証・競合確認・保存を一つの RPC にまとめます。
create or replace function public.lab_share_applications(p_items jsonb, p_listed boolean)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  who uuid := lab_private.active_user();
  item jsonb;
  seen jsonb := '{}'::jsonb;
  identity_key text;
  v_company text;
  normalized text;
  v_track text;
  yr integer;
  stat text;
  prev_id uuid;
  prev_status text;
  existing_id uuid;
  existing_status text;
  new_id uuid;
  recent_count integer;
  inserted integer := 0;
  updated integer := 0;
  unchanged integer := 0;
begin
  perform 1 from lab_private.members where user_id = who and not blocked for update;
  if not found then raise exception 'lab_membership_required' using errcode = '42501'; end if;
  if p_listed is null or p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'lab_share_invalid';
  end if;
  if jsonb_array_length(p_items) not between 1 and 500 then raise exception 'lab_share_invalid'; end if;
  select count(*) into recent_count from lab_private.posts
    where author_id = who and application_status is not null and created_at > now() - interval '1 day';

  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object' then raise exception 'lab_share_invalid'; end if;
    if not (item ?& array['company','track','year','status'])
      or (item - array['company','track','year','status','previous_id','previous_status']) <> '{}'::jsonb
      or jsonb_typeof(item->'company') <> 'string' or jsonb_typeof(item->'track') <> 'string'
      or jsonb_typeof(item->'status') <> 'string'
      or jsonb_typeof(item->'year') not in ('number','null')
      or (item ? 'previous_id') <> (item ? 'previous_status') then
      raise exception 'lab_share_invalid';
    end if;
    v_company := btrim(item->>'company');
    v_track := item->>'track';
    stat := item->>'status';
    yr := null;
    if item->'year' <> 'null'::jsonb then
      if (item->>'year') !~ '^[0-9]{4}$' then raise exception 'lab_share_invalid'; end if;
      yr := (item->>'year')::integer;
      if yr not between 2000 and 2100 then raise exception 'lab_share_invalid'; end if;
    end if;
    if v_company is null or v_company !~ '[^[:space:]]' or char_length(v_company) > 80
      or v_company ~ '[[:cntrl:]]'
      or v_track not in ('本選考','早期選考','夏インターン','秋インターン','冬インターン','インターン','その他')
      or stat not in ('気になる','応募済み','選考中','採用','不採用','辞退','非公開') then
      raise exception 'lab_share_invalid';
    end if;
    normalized := normalize(v_company, NFKC);
    if normalized ~* $pattern$(https?://|www\.|[a-z0-9][a-z0-9.-]*\.(com|net|org|jp|co|io|me|info|biz|dev|app)([^a-z0-9]|$)|[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+)$pattern$
      or normalized ~ $pattern$(\+81([[:space:]()-]*[0-9]){9}|0[0-9][0-9[:space:]()ー-]{7,14}[0-9])$pattern$
      or normalized ~* $pattern$(id|メールアドレス|電話番号|連絡先)[[:space:]]*[:=][[:space:]]*[^[:space:]]$pattern$
      or normalized ~* $pattern$(login[[:space:]]*id|user[[:space:]]*id|my[[:space:]]*page[[:space:]]*id|line[[:space:]]*id|ログイン[[:space:]]*id|マイページ[[:space:]]*id|メールアドレス|電話番号|連絡先)[[:space:]]+[^[:space:]]$pattern$ then
      raise exception 'lab_contact';
    end if;
    identity_key := jsonb_build_array(lab_private.company_share_key(v_company), v_track, yr)::text;
    if seen ? identity_key then raise exception 'lab_share_duplicate'; end if;
    seen := seen || jsonb_build_object(identity_key, true);

    prev_id := null;
    prev_status := null;
    if item ? 'previous_id' then
      if jsonb_typeof(item->'previous_id') <> 'string' or jsonb_typeof(item->'previous_status') <> 'string'
        or (item->>'previous_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or (item->>'previous_status') not in ('気になる','応募済み','選考中','採用','不採用','辞退','非公開') then
        raise exception 'lab_share_invalid';
      end if;
      prev_id := (item->>'previous_id')::uuid;
      prev_status := item->>'previous_status';
    end if;

    select id, application_status into existing_id, existing_status from lab_private.posts
      where author_id = who and application_status is not null
        and lab_private.company_share_key(posts.company) = lab_private.company_share_key(v_company)
        and posts.track = v_track and coalesce(posts.year, 0) = coalesce(yr, 0)
      for update;
    if found then
      if prev_id is not null and prev_id <> existing_id then raise exception 'lab_share_conflict'; end if;
      if existing_status = stat then
        unchanged := unchanged + 1;
      else
        if prev_id is null or prev_status is distinct from existing_status then raise exception 'lab_share_conflict'; end if;
        update lab_private.posts set application_status = stat where id = existing_id;
        updated := updated + 1;
      end if;
    else
      if prev_id is not null then raise exception 'lab_share_conflict'; end if;
      if recent_count >= 500 then raise exception 'lab_share_limit'; end if;
      insert into lab_private.posts(author_id, company, year, track, stage, note, application_status)
        values (who, v_company, yr, v_track, '非公開', '', stat) returning id into new_id;
      if p_listed and not public.lab_set_listing(new_id, true) then raise exception 'lab_listing_failed'; end if;
      inserted := inserted + 1;
      recent_count := recent_count + 1;
    end if;
  end loop;
  return jsonb_build_object('inserted', inserted, 'updated', updated, 'unchanged', unchanged);
end
$fn$;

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
        || case when p.application_status is not null
        then jsonb_build_object('status', p.application_status) else '{}'::jsonb end
      order by p.year desc nulls last, p.created_at desc
    ), '[]'::jsonb)
    from lab_private.posts p
    left join lab_private.senior_codes s on p.senior_listed and s.user_id = p.author_id)
  );
end
$fn$;

revoke all on function public.lab_share_applications(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.lab_share_applications(jsonb, boolean) to authenticated;
commit;
