-- 管理SQL適用後の確認です。架空UUIDのみを使用し、例外で全変更を戻します。
-- コード変更と申請取消を含むため、利用の少ない時間に実行してください。
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  code text := replace(gen_random_uuid()::text, '-', '');
  next_code text := replace(gen_random_uuid()::text, '-', '');
  company text := '架空検証' || gen_random_uuid()::text;
  first_id uuid;
  second_id uuid;
  own_id uuid;
  own_item jsonb;
  rejected boolean;
  i integer;
begin
  begin
    if has_function_privilege('anon', 'public.lab_admin_members()', 'EXECUTE')
      or has_function_privilege('anon', 'public.lab_rotate_code(text)', 'EXECUTE')
      or has_table_privilege('authenticated', 'lab_private.join_requests', 'SELECT,INSERT,UPDATE,DELETE')
      or not (select relrowsecurity from pg_class where oid = 'lab_private.join_requests'::regclass) then
      raise exception 'Unexpected permissions';
    end if;
    insert into lab_private.members(user_id, is_admin) values (a, true);
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'admin' or not public.lab_is_member()
      or public.lab_room()->>'admin' <> 'true' then raise exception 'Admin access failed'; end if;
    if jsonb_typeof(public.lab_admin_members()) <> 'array' then raise exception 'Admin list failed'; end if;
    if public.lab_leave() then raise exception 'Admin left'; end if;
    if public.lab_admin_decide(a, 'block') then raise exception 'Admin self blocking'; end if;
    if public.lab_rotate_code('short') then raise exception 'Short code accepted'; end if;
    if public.lab_rotate_code('日本語日本語日本語日本語') then raise exception 'Non-ASCII code accepted'; end if;
    if public.lab_rotate_code('has spaces in code') then raise exception 'Whitespace code accepted'; end if;
    if not public.lab_rotate_code(code) then raise exception 'Code rotation failed'; end if;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'none' or public.lab_room()->>'member' <> 'false' then
      raise exception 'Nonmember access';
    end if;
    rejected := false;
    begin
      perform public.lab_admin_members();
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonadmin listed members'; end if;
    rejected := false;
    begin
      perform public.lab_rotate_code(next_code);
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonadmin rotated code'; end if;
    rejected := false;
    begin
      perform public.lab_admin_decide(a, 'block');
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonadmin decided membership'; end if;
    rejected := false;
    begin
      perform public.lab_post(company, 2027, '本選考', '面接', '');
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonmember posted'; end if;
    for i in 1..5 loop
      if public.lab_join('wrong') <> 'invalid' then raise exception 'Invalid attempt failed'; end if;
    end loop;
    if public.lab_join(code) <> 'limited' then raise exception 'Rate limit failed'; end if;
    delete from lab_private.attempts where user_id = b;
    if public.lab_join(code) <> 'pending' then raise exception 'Request failed'; end if;
    if public.lab_access() <> 'pending' then raise exception 'Pending state incorrect'; end if;
    if public.lab_room()->>'access' <> 'pending' then raise exception 'Pending room access incorrect'; end if;
    if public.lab_is_member() then raise exception 'Pending member access'; end if;

    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_admin_decide(b, 'approve') then raise exception 'Approval failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'member' or not public.lab_is_member() then raise exception 'Member access failed'; end if;
    first_id := public.lab_post_listed(company, 2027, '本選考', '面接', '検証');
    second_id := public.lab_post(company, 2028, '本選考', '面接', '');
    if jsonb_array_length(public.lab_my_posts()) <> 2 then raise exception 'Own posts missing'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_update_sharing(array[first_id], true, true, true) <> 0 then
      raise exception 'Admin changed another member post';
    end if;
    if public.lab_delete_posts(array[first_id]) <> 0 then raise exception 'Admin deleted another member post'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    select value into own_item from jsonb_array_elements(public.lab_my_posts()) where value->>'id' = first_id::text;
    if own_item is null or own_item->>'year' <> '2027' or own_item->>'stage' <> '面接'
      or own_item->>'note' <> '検証' or not (own_item ? 'senior_code') then
      raise exception 'Foreign post was changed';
    end if;
    rejected := false;
    begin
      perform public.lab_update_sharing(array[first_id, second_id], true, true, true);
    exception when raise_exception then
      if sqlerrm <> 'lab_year_conflict' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Year conflict accepted'; end if;
    if public.lab_update_sharing(array[first_id], false, true, true) <> 1 then
      raise exception 'Privacy update failed';
    end if;
    select value into own_item from jsonb_array_elements(public.lab_my_posts()) where value->>'id' = first_id::text;
    if own_item->>'stage' <> '非公開' or own_item->>'note' <> '検証' or own_item ? 'senior_code' then
      raise exception 'Privacy settings not applied';
    end if;
    perform public.lab_share_applications(jsonb_build_array(jsonb_build_object(
      'company', company, 'track', '夏インターン', 'year', 2027, 'status', '採用')), true);
    select (value->>'id')::uuid into own_id from jsonb_array_elements(public.lab_my_posts())
      where value->>'track' = '夏インターン';
    if own_id is null then raise exception 'Bulk post missing'; end if;
    if public.lab_update_sharing(array[own_id], true, true, true) <> 1 then
      raise exception 'Bulk privacy update failed';
    end if;
    select value into own_item from jsonb_array_elements(public.lab_my_posts()) where value->>'id' = own_id::text;
    if own_item->'year' <> 'null'::jsonb or own_item->>'status' <> '非公開' or own_item ? 'senior_code' then
      raise exception 'Bulk privacy settings not applied';
    end if;
    if public.lab_delete_posts(array[own_id]) <> 1 then raise exception 'Bulk cleanup failed'; end if;
    if public.lab_delete_posts(array[a]) <> 0 then raise exception 'Foreign deletion accepted'; end if;

    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    if public.lab_join(code) <> 'pending' then raise exception 'Request failed'; end if;
    if not public.lab_leave() then raise exception 'Pending cancellation failed'; end if;
    if public.lab_access() <> 'none' then raise exception 'Cancelled request retained'; end if;
    if public.lab_join(code) <> 'pending' then raise exception 'Second request failed'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_rotate_code(next_code) then raise exception 'Second rotation failed'; end if;
    if not public.lab_admin_decide(b, 'block') then raise exception 'Blocking failed'; end if;
    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'none' then raise exception 'Request retained'; end if;
    if public.lab_join(code) <> 'invalid' then raise exception 'Old code retained'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'blocked' then raise exception 'Blocked state missing'; end if;
    if public.lab_is_member() then raise exception 'Blocked member access'; end if;
    if public.lab_join(next_code) <> 'blocked' then raise exception 'Blocked rejoin'; end if;
    if public.lab_room()->>'member' <> 'false' then raise exception 'Blocked room access'; end if;
    if jsonb_array_length(public.lab_my_posts()) <> 2 then raise exception 'Blocked owner lost management'; end if;
    if public.lab_delete_posts(array[first_id]) <> 1 then raise exception 'Blocked owner cannot delete'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_admin_decide(b, 'unblock') then raise exception 'Unblock failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'none' then raise exception 'Unblock state incorrect'; end if;
    if public.lab_join(next_code) <> 'pending' then raise exception 'Unblock should require new approval'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_admin_decide(b, 'reject') then raise exception 'Rejection failed'; end if;
    if public.lab_admin_decide(b, 'approve') then raise exception 'Rejected request approved'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_access() <> 'none' then raise exception 'Former member state incorrect'; end if;
    if public.lab_delete_posts(array[second_id]) <> 1 then raise exception 'Former member management failed'; end if;
    raise exception using errcode = 'ZX001', message = 'rollback admin test fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
  raise notice 'Lab admin checks passed; all fixtures rolled back';
end
$test$;
