-- room、seniors、bulk の順に適用後に実行します。
-- 架空 UUID のみ使用し、成功時も失敗時も変更は残しません。
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  code text := gen_random_uuid()::text;
  v_company text := '架空検証A社';
  v_second_company text := '架空検証B社';
  payload jsonb;
  first_item jsonb;
  second_item jsonb;
  result jsonb;
  room jsonb;
  item jsonb;
  manual_id uuid;
  first_id uuid;
  second_id uuid;
  old_code text;
  rejected boolean;
  role_name text;
  i integer;
begin
  begin
    if has_function_privilege('anon', 'public.lab_share_applications(jsonb,boolean)', 'EXECUTE')
      or not has_function_privilege('authenticated', 'public.lab_share_applications(jsonb,boolean)', 'EXECUTE') then
      raise exception 'Unexpected bulk RPC permissions';
    end if;
    foreach role_name in array array['anon','authenticated'] loop
      if has_table_privilege(role_name, 'lab_private.posts', 'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Direct post access for %', role_name;
      end if;
    end loop;
    update lab_private.settings set code_hash = extensions.crypt(code, extensions.gen_salt('bf', 6)) where singleton;
    if not found then raise exception 'Missing lab settings row'; end if;
    insert into lab_private.members(user_id, is_admin) values (admin_id, true);

    first_item := jsonb_build_object('company', v_company, 'track', '本選考', 'year', 2027, 'status', '応募済み');
    second_item := jsonb_build_object('company', v_second_company, 'track', '本選考', 'year', null, 'status', '気になる');
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(first_item), false);
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonmember can share'; end if;
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Request A failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(a, 'approve') is distinct from true then raise exception 'Approval A failed'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    manual_id := public.lab_post(v_company, 2027, '本選考', '面接', '従来の手動投稿');

    result := public.lab_share_applications(jsonb_build_array(first_item, second_item), true);
    if result <> '{"inserted":2,"updated":0,"unchanged":0}'::jsonb then raise exception 'Insert counts incorrect'; end if;
    select id into first_id from lab_private.posts where author_id = a and application_status is not null
      and lab_private.company_share_key(lab_private.posts.company) = lab_private.company_share_key(v_company);
    select id into second_id from lab_private.posts where author_id = a and application_status is not null
      and lab_private.company_share_key(lab_private.posts.company) = lab_private.company_share_key(v_second_company);
    if first_id is null or second_id is null then raise exception 'Missing synthetic posts'; end if;
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = manual_id::text;
    if item is null or item ? 'status' then raise exception 'Manual post changed'; end if;
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = first_id::text;
    old_code := item->>'senior_code';
    if item->>'status' is distinct from '応募済み' or item->>'stage' is distinct from '非公開'
      or item->>'note' is distinct from '' or old_code is null or old_code !~ '^[0-9A-F]{10}$' then
      raise exception 'Bulk fields incorrect';
    end if;

    result := public.lab_share_applications(jsonb_build_array(first_item, second_item), false);
    if result <> '{"inserted":0,"updated":0,"unchanged":2}'::jsonb then raise exception 'Retry not idempotent'; end if;
    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(first_item,
        first_item || jsonb_build_object('company', '  ' || v_company || '  ')), false);
    exception when raise_exception then
      if sqlerrm <> 'lab_share_duplicate' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Duplicate accepted'; end if;

    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(first_item || '{"extra":true}'::jsonb), false);
    exception when raise_exception then
      if sqlerrm <> 'lab_share_invalid' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Unknown field accepted'; end if;
    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(first_item ||
        jsonb_build_object('company', 'test@example.com')), false);
    exception when raise_exception then
      if sqlerrm <> 'lab_contact' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Contact accepted'; end if;

    -- 一件目の更新後に二件目で競合しても、更新を残しません。
    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(
        first_item || jsonb_build_object('status','選考中','previous_id',first_id,'previous_status','応募済み'),
        second_item || jsonb_build_object('status','選考中','previous_id',second_id,'previous_status','採用')
      ), false);
    exception when raise_exception then
      if sqlerrm <> 'lab_share_conflict' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Stale update accepted'; end if;
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = first_id::text;
    if item->>'status' is distinct from '応募済み' then raise exception 'Partial update committed'; end if;
    result := public.lab_share_applications(jsonb_build_array(first_item ||
      jsonb_build_object('status','選考中','previous_id',first_id,'previous_status','応募済み')), false);
    if result <> '{"inserted":0,"updated":1,"unchanged":0}'::jsonb then raise exception 'Update failed'; end if;
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = first_id::text;
    if item->>'senior_code' is distinct from old_code then raise exception 'Update changed listing'; end if;

    if not public.lab_delete(second_id) then raise exception 'Delete failed'; end if;
    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(second_item ||
        jsonb_build_object('previous_id',second_id,'previous_status','気になる')), false);
    exception when raise_exception then
      if sqlerrm <> 'lab_share_conflict' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Deleted post recreated'; end if;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Request B failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(b, 'approve') is distinct from true then raise exception 'Approval B failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = first_id::text;
    if item->>'status' is distinct from '選考中' or item->>'mine' is distinct from 'false' then
      raise exception 'Member cannot see anonymous status';
    end if;
    result := public.lab_share_applications(jsonb_build_array(first_item), false);
    if result <> '{"inserted":1,"updated":0,"unchanged":0}'::jsonb then raise exception 'Authors share identity'; end if;

    -- 手動投稿30件と一括投稿500件の制限を独立して確認します。
    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Request C failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(c, 'approve') is distinct from true then raise exception 'Approval C failed'; end if;
    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    select jsonb_agg(jsonb_build_object('company', '架空一括' || n,
      'track','本選考','year',2027,'status','気になる')) into payload from generate_series(1,500) n;
    result := public.lab_share_applications(payload, false);
    if result <> '{"inserted":500,"updated":0,"unchanged":0}'::jsonb then raise exception '500 inserts failed'; end if;
    rejected := false;
    begin
      perform public.lab_share_applications(jsonb_build_array(second_item), false);
    exception when raise_exception then
      if sqlerrm <> 'lab_share_limit' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Bulk limit missing'; end if;
    perform public.lab_post('架空手動C社', 2027, '本選考', '面接', '');

    perform set_config('request.jwt.claim.sub', d::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', d, 'role', 'authenticated')::text, true);
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Request D failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(d, 'approve') is distinct from true then raise exception 'Approval D failed'; end if;
    perform set_config('request.jwt.claim.sub', d::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', d, 'role', 'authenticated')::text, true);
    for i in 1..30 loop
      perform public.lab_post('架空手動D社', 2027, '本選考', '面接', '');
    end loop;
    result := public.lab_share_applications(jsonb_build_array(first_item), false);
    if result <> '{"inserted":1,"updated":0,"unchanged":0}'::jsonb then raise exception 'Manual quota affected bulk'; end if;

    raise exception using errcode = 'ZX001', message = 'rollback bulk test fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
  raise notice 'Lab bulk access checks passed; all fixtures rolled back';
end
$test$;
