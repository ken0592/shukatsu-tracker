-- 架空UUIDのみ使用します。コード変更・申請取消を伴うため利用の少ない時間に実行してください。
-- すべての変更は例外でロールバックします。
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  code text := replace(gen_random_uuid()::text, '-', '');
  next_code text := replace(gen_random_uuid()::text, '-', '');
  first_inv jsonb;
  second_inv jsonb;
  current_inv jsonb;
  b_inv jsonb;
  rejected boolean;
  i integer;
begin
  begin
    if has_table_privilege('authenticated', 'lab_private.invites', 'SELECT,INSERT,UPDATE,DELETE')
      or has_function_privilege('anon', 'public.lab_issue_invite()', 'EXECUTE')
      or not (select relrowsecurity from pg_class where oid = 'lab_private.invites'::regclass) then
      raise exception 'Unexpected invite permissions';
    end if;
    insert into lab_private.members(user_id, is_admin) values (a, true);
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_rotate_code(code) then raise exception 'Code setup failed'; end if;
    first_inv := public.lab_issue_invite();
    second_inv := public.lab_issue_invite();
    if first_inv->>'token' !~ '^[0-9a-f]{32}$' or second_inv->>'token' !~ '^[0-9a-f]{32}$'
      or first_inv->>'token' = second_inv->>'token' then raise exception 'Invalid token'; end if;
    if public.lab_invite_state((first_inv->>'id')::uuid) <> 'revoked' then raise exception 'Old invite active'; end if;
    if public.lab_invite_state((second_inv->>'id')::uuid) <> 'active' then raise exception 'New invite inactive'; end if;
    if (second_inv->>'join_count')::integer is distinct from 0
      or public.lab_invite_status((second_inv->>'id')::uuid) <> '{"state":"active","join_count":0}'::jsonb then
      raise exception 'New invite count missing';
    end if;
    if not exists (select 1 from lab_private.invites where id = (second_inv->>'id')::uuid
      and token_hash = extensions.digest(second_inv->>'token', 'sha256')) then
      raise exception 'Token digest missing';
    end if;
    -- 旧方式で消費済みの招待を再有効化しないことも確認します。
    update lab_private.invites set used_at = clock_timestamp(), revoked_at = null
      where id = (first_inv->>'id')::uuid;
    if public.lab_invite_state((first_inv->>'id')::uuid) <> 'used' then
      raise exception 'Legacy used state missing';
    end if;
    if public.lab_accept_invite(second_inv->>'token', code) <> 'member' then raise exception 'Member consumed invite'; end if;
    if public.lab_invite_state((second_inv->>'id')::uuid) <> 'active' then raise exception 'Invite consumed by member'; end if;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_invite_state((second_inv->>'id')::uuid) <> 'none' then raise exception 'Foreign state exposed'; end if;
    if public.lab_revoke_invite((second_inv->>'id')::uuid) then raise exception 'Foreign revoke accepted'; end if;
    rejected := false;
    begin
      perform public.lab_issue_invite();
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Nonmember issued invite'; end if;
    if public.lab_accept_invite('malformed', code) <> 'expired' then raise exception 'Malformed token accepted'; end if;
    if public.lab_accept_invite(first_inv->>'token', 'wrong') <> 'expired' then
      raise exception 'Revoked token checked code';
    end if;
    if public.lab_accept_invite(first_inv->>'token', code) <> 'expired' then
      raise exception 'Revoked token revealed code';
    end if;
    if public.lab_accept_invite(replace(gen_random_uuid()::text, '-', ''), 'wrong') <> 'expired' then
      raise exception 'Unknown token checked code';
    end if;
    if exists (select 1 from lab_private.attempts where user_id = b) then
      raise exception 'Invalid token changed code attempts';
    end if;
    if public.lab_join(code) <> 'pending' then raise exception 'Pending setup failed'; end if;
    for i in 1..5 loop
      if public.lab_accept_invite(second_inv->>'token', 'wrong') <> 'invalid' then
        raise exception 'Pending code check failed';
      end if;
    end loop;
    if public.lab_accept_invite(second_inv->>'token', code) <> 'limited' then raise exception 'Rate limit bypassed'; end if;
    delete from lab_private.attempts where user_id = b;
    if public.lab_accept_invite(second_inv->>'token', code) <> 'joined' then raise exception 'Invite acceptance failed'; end if;
    if public.lab_access() <> 'member' then raise exception 'Membership missing'; end if;
    if public.lab_accept_invite(second_inv->>'token', 'wrong') <> 'member' then
      raise exception 'Repeat member join failed';
    end if;
    if public.lab_invite_status((second_inv->>'id')::uuid) <> '{"state":"none","join_count":0}'::jsonb then
      raise exception 'Foreign invite count exposed';
    end if;
    b_inv := public.lab_issue_invite();
    if not public.lab_leave() then raise exception 'Leave failed'; end if;
    if public.lab_invite_state((b_inv->>'id')::uuid) <> 'revoked' then raise exception 'Leave did not revoke'; end if;

    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    if public.lab_accept_invite(second_inv->>'token', 'wrong') <> 'invalid' then raise exception 'Shared invite skipped code'; end if;
    if public.lab_accept_invite(second_inv->>'token', code) <> 'joined' then raise exception 'Shared invite rejected second user'; end if;
    if public.lab_accept_invite(second_inv->>'token', code) <> 'member' then raise exception 'Repeat shared invite failed'; end if;
    if public.lab_accept_invite(b_inv->>'token', code) <> 'expired' then raise exception 'Former issuer invite accepted'; end if;

    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if public.lab_invite_state((second_inv->>'id')::uuid) <> 'active' then raise exception 'Shared invite consumed'; end if;
    if public.lab_invite_status((second_inv->>'id')::uuid) <> '{"state":"active","join_count":2}'::jsonb then
      raise exception 'Shared invite count incorrect';
    end if;
    current_inv := public.lab_issue_invite();
    if public.lab_invite_state((second_inv->>'id')::uuid) <> 'revoked' then raise exception 'Reissue did not revoke'; end if;
    if not public.lab_revoke_invite((current_inv->>'id')::uuid) then raise exception 'Revoke failed'; end if;
    if public.lab_accept_invite(current_inv->>'token', code) <> 'expired' then raise exception 'Revoked token accepted'; end if;
    current_inv := public.lab_issue_invite();
    update lab_private.invites set created_at = clock_timestamp() - interval '20 minutes',
      expires_at = clock_timestamp() - interval '10 minutes' where id = (current_inv->>'id')::uuid;
    if public.lab_invite_state((current_inv->>'id')::uuid) <> 'expired' then raise exception 'Expiry failed'; end if;
    if public.lab_accept_invite(current_inv->>'token', code) <> 'expired' then raise exception 'Expired token accepted'; end if;
    current_inv := public.lab_issue_invite();
    rejected := false;
    begin
      perform public.lab_issue_invite();
    exception when raise_exception then
      if sqlerrm <> 'lab_invite_limit' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'Issuance limit missing'; end if;
    if not public.lab_rotate_code(next_code) then raise exception 'Rotation failed'; end if;
    if public.lab_invite_state((current_inv->>'id')::uuid) <> 'revoked' then raise exception 'Rotation did not revoke'; end if;

    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_join(next_code) <> 'pending' then raise exception 'Rejoin request failed'; end if;
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_admin_decide(b, 'approve') then raise exception 'Approval failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    b_inv := public.lab_issue_invite();
    -- 有効な招待を別の架空会員から発行し、ブロック済みユーザーで試します。
    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
    current_inv := public.lab_issue_invite();
    perform set_config('request.jwt.claim.sub', a::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    if not public.lab_admin_decide(b, 'block') then raise exception 'Block failed'; end if;
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    if public.lab_invite_state((b_inv->>'id')::uuid) <> 'revoked' then raise exception 'Block did not revoke'; end if;
    if public.lab_accept_invite(b_inv->>'token', next_code) <> 'expired' then raise exception 'Revoked token not expired'; end if;
    if public.lab_accept_invite(current_inv->>'token', next_code) <> 'blocked' then raise exception 'Blocked accepted'; end if;
    raise exception using errcode = 'ZX001', message = 'rollback invite test fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
  raise notice 'Lab invite checks passed; all fixtures rolled back';
end
$test$;
