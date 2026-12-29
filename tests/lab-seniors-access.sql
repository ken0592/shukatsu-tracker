-- room、seniors、bulk、admin の順に適用した後に実行します。
-- 成功時も失敗時も生成したテストデータを残しません。
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  code text := gen_random_uuid()::text;
  old_post uuid;
  a_post uuid;
  a_second uuid;
  b_post uuid;
  room jsonb;
  item jsonb;
  a_code text;
  b_code text;
  role_name text;
begin
  begin
    if not (select relrowsecurity from pg_class where oid = 'lab_private.senior_codes'::regclass) then
      raise exception 'RLS missing on senior codes';
    end if;
    foreach role_name in array array['anon', 'authenticated'] loop
      if has_table_privilege(role_name, 'lab_private.senior_codes', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then
        raise exception 'Direct code access for %', role_name;
      end if;
    end loop;
    if has_function_privilege('anon', 'public.lab_is_member()', 'EXECUTE')
      or has_function_privilege('anon', 'public.lab_set_listing(uuid,boolean)', 'EXECUTE')
      or has_function_privilege('anon', 'public.lab_post_listed(text,integer,text,text,text)', 'EXECUTE') then
      raise exception 'Anonymous execution allowed';
    end if;
    if not has_function_privilege('authenticated', 'public.lab_is_member()', 'EXECUTE')
      or not has_function_privilege('authenticated', 'public.lab_set_listing(uuid,boolean)', 'EXECUTE')
      or not has_function_privilege('authenticated', 'public.lab_post_listed(text,integer,text,text,text)', 'EXECUTE') then
      raise exception 'Authenticated execution missing';
    end if;

    update lab_private.settings
       set code_hash = extensions.crypt(code, extensions.gen_salt('bf', 6))
     where singleton = true;
    if not found then raise exception 'Missing lab settings row'; end if;
    insert into lab_private.members(user_id, is_admin) values (admin_id, true);

    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_is_member() is distinct from false then raise exception 'Nonmember status incorrect'; end if;
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Request A failed'; end if;
    if public.lab_is_member() is distinct from false then raise exception 'Pending A is member'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(a, 'approve') is distinct from true then raise exception 'Approval A failed'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_is_member() is distinct from true then raise exception 'Member status incorrect'; end if;
    old_post := public.lab_post('架空先輩テスト企業', 2027, '本選考', '面接', '従来の投稿');
    a_post := public.lab_post_listed('架空先輩テスト企業', 2027, '本選考', '面接', '同意済み');
    a_second := public.lab_post_listed('架空先輩テスト企業', 2027, '本選考', '面接', '二件目');
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = old_post::text;
    if item is null or item ? 'senior_code' then raise exception 'Legacy post listed by default'; end if;
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_post::text;
    a_code := item->>'senior_code';
    if a_code is null or a_code !~ '^[0-9A-F]{10}$' or item->>'mine' is distinct from 'true' then
      raise exception 'Invalid senior code or ownership';
    end if;
    if item - array['id','company','year','track','stage','note','mine','senior_code'] <> '{}'::jsonb then
      raise exception 'Unexpected author information';
    end if;
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_second::text;
    if item->>'senior_code' is distinct from a_code then raise exception 'Code differs for same author'; end if;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_set_listing(a_post, false) is distinct from false then raise exception 'Nonmember changed consent'; end if;
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Request B failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(b, 'approve') is distinct from true then raise exception 'Approval B failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_set_listing(a_post, false) is distinct from false then raise exception 'Other author changed consent'; end if;
    b_post := public.lab_post_listed('架空先輩テスト企業', 2027, '本選考', '面接', '別の投稿');
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = b_post::text;
    b_code := item->>'senior_code';
    if b_code is null or b_code !~ '^[0-9A-F]{10}$' or b_code = a_code then raise exception 'Codes not unique'; end if;
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_post::text;
    if item->>'senior_code' is distinct from a_code or item->>'mine' is distinct from 'false' then
      raise exception 'Shared code or anonymity incorrect';
    end if;
    if item - array['id','company','year','track','stage','note','mine','senior_code'] <> '{}'::jsonb then
      raise exception 'Unexpected author information';
    end if;

    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_set_listing(a_post, false) is distinct from true then raise exception 'Opt-out failed'; end if;
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_post::text;
    if item is null or item ? 'senior_code' then raise exception 'Opt-out still exposes code'; end if;
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_second::text;
    if item->>'senior_code' is distinct from a_code then raise exception 'Opt-out changed other posts'; end if;
    if public.lab_set_listing(a_post, true) is distinct from true then raise exception 'Opt-in failed'; end if;
    if public.lab_leave() is distinct from true then raise exception 'Leave failed'; end if;
    if public.lab_is_member() is distinct from false then raise exception 'Former member status incorrect'; end if;
    if public.lab_set_listing(a_post, false) is distinct from false then raise exception 'Former member changed consent'; end if;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_post::text;
    if item->>'senior_code' is distinct from a_code then raise exception 'Code lost after leave'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_join(code) is distinct from 'pending' then raise exception 'Rejoin request failed'; end if;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
    if public.lab_admin_decide(a, 'approve') is distinct from true then raise exception 'Reapproval failed'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    room := public.lab_room();
    select value into item from jsonb_array_elements(room->'posts') where value->>'id' = a_post::text;
    if item->>'senior_code' is distinct from a_code then raise exception 'Code changed after rejoin'; end if;

    raise exception using errcode = 'ZX001', message = 'rollback senior test fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
  raise notice 'Lab senior access checks passed; all fixtures rolled back';
end
$test$;
