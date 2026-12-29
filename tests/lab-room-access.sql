-- Supabase SQL Editor 用。成功時も内部の変更をすべてロールバックします。
-- 実ユーザーの ID や投稿は取得せず、生成した UUID のみを検証します。
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  code text := gen_random_uuid()::text;
  post_id uuid;
  own_id uuid;
  room jsonb;
  item jsonb;
  rejected boolean;
  i integer;
  tbl text;
  role_name text;
begin
  -- 例外を利用したサブトランザクションで、SQL Editor が自動コミットしても残さない。
  begin
    foreach tbl in array array['settings', 'members', 'posts', 'attempts', 'join_requests'] loop
      if not (select relrowsecurity from pg_class where oid = ('lab_private.' || tbl)::regclass) then
        raise exception 'RLS missing on %', tbl;
      end if;
      foreach role_name in array array['anon', 'authenticated'] loop
        if has_table_privilege(role_name, 'lab_private.' || tbl, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then
          raise exception 'Unexpected direct table access on % for %', tbl, role_name;
        end if;
      end loop;
    end loop;

    update lab_private.settings
       set code_hash = extensions.crypt(code, extensions.gen_salt('bf', 6))
     where singleton = true;
    if not found then raise exception 'Missing lab settings row'; end if;
    -- 外部ユーザーを作らず、遅延外部キーを使う架空の管理者を作ります。
    insert into lab_private.members(user_id, is_admin) values (admin_id, true);

    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    room := public.lab_room();
    if room->>'member' is distinct from 'false' then raise exception 'Nonmember can enter'; end if;
    rejected := false;
    begin
      perform public.lab_post('架空テスト企業', 2027, '本選考', '面接', 'テスト');
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonmember can post'; end if;
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Valid request failed'; end if;
    if public.lab_access() is distinct from 'pending' or public.lab_room()->>'member' is distinct from 'false' then
      raise exception 'Pending user can enter';
    end if;
    rejected := false;
    begin
      perform public.lab_admin_decide(a, 'approve');
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonadmin can approve'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(a, 'approve') is distinct from true then raise exception 'Approval failed'; end if;
    if public.lab_leave() is distinct from false then raise exception 'Admin can leave'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_access() is distinct from 'member' then raise exception 'Approval did not grant access'; end if;
    post_id := public.lab_post('架空テスト企業', 2027, '本選考', '面接', '架空の共有メモ');
    if post_id is null then raise exception 'Post failed'; end if;
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = post_id::text;
    if room->>'member' is distinct from 'true' or item->>'mine' is distinct from 'true' then
      raise exception 'Author cannot see own post';
    end if;
    if item - array['id','company','year','track','stage','note','mine'] <> '{}'::jsonb then
      raise exception 'Post exposes unexpected fields';
    end if;

    foreach tbl in array array['連絡先 test@example.com', 'https://example.com', '電話番号 090-1234-5678', 'マイページID: ABC123'] loop
      rejected := false;
      begin
        perform public.lab_post('架空テスト企業', 2027, '本選考', '面接', tbl);
      exception when raise_exception then
        if sqlerrm <> 'lab_contact' then raise; end if;
        rejected := true;
      end;
      if not rejected then raise exception 'Contact pattern accepted'; end if;
    end loop;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Second request failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(b, 'approve') is distinct from true then raise exception 'Second approval failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = post_id::text;
    if item is null or item->>'mine' is distinct from 'false' then raise exception 'Anonymous post visibility failed'; end if;
    if item - array['id','company','year','track','stage','note','mine'] <> '{}'::jsonb then
      raise exception 'Author information exposed';
    end if;
    if public.lab_delete(post_id) is distinct from false then raise exception 'Other member can delete'; end if;
    own_id := public.lab_post('架空テスト企業', 2027, '本選考', '面接', '削除テスト');
    if public.lab_delete(own_id) is distinct from true then raise exception 'Author cannot delete own post'; end if;

    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_leave() is distinct from true then raise exception 'Leave failed'; end if;
    if public.lab_room()->>'member' is distinct from 'false' then raise exception 'Leave did not revoke access'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = post_id::text;
    if item is null or item->>'mine' is distinct from 'false' then raise exception 'Post not retained after leave'; end if;

    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    for i in 1..5 loop
      if public.lab_join('incorrect-' || code) not in ('invalid', 'limited', 'blocked') then
        raise exception 'Incorrect code accepted';
      end if;
    end loop;
    if public.lab_join(code) not in ('limited', 'blocked') then raise exception 'Rate limit missing'; end if;

    raise exception using errcode = 'ZX001', message = 'rollback lab test fixtures';
  exception when sqlstate 'ZX001' then
    null;
  end;
  raise notice 'Lab room access checks passed; all fixtures rolled back';
end
$test$;
