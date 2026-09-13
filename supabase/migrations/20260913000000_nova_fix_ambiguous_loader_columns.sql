begin;

-- Fix "column reference is ambiguous" errors caused by unqualified column names
-- colliding with RETURNS TABLE OUT parameters (Postgres error 42702).
--
-- Root cause: nova_projects AND nova_scripts both have loader_enabled, and several
-- RPCs use RETURNS TABLE OUT params with the same names as table columns
-- (loader_enabled, loader_killswitch, email, display_name, role, id, ...).
-- Any unqualified reference (e.g. coalesce(p_enabled, loader_enabled)) is then
-- ambiguous between the table column and the OUT param.
--
-- Rule enforced here (and going forward): every table gets an alias and every
-- column reference is qualified (p./s./m./prof.), plus #variable_conflict
-- use_column as a fail-safe so any future unqualified reference resolves to the
-- column instead of raising 42702.

-- ---------- 1. nova_update_project_loader (reported: loader_enabled ambiguous) ----------
create or replace function public.nova_update_project_loader(p_project_id uuid, p_universal_script_id uuid, p_enabled boolean, p_killswitch boolean)
returns table (loader_slug text, loader_enabled boolean, loader_killswitch boolean, universal_script_id uuid)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
#variable_conflict use_column
declare v_project public.nova_projects;
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if p_universal_script_id is not null and not exists (
    select 1 from public.nova_scripts s where s.id = p_universal_script_id and s.project_id = p_project_id and s.deleted_at is null
  ) then raise exception 'INVALID_UNIVERSAL_SCRIPT'; end if;
  update public.nova_projects p
  set universal_script_id = p_universal_script_id,
      loader_enabled = coalesce(p_enabled, p.loader_enabled),
      loader_killswitch = coalesce(p_killswitch, p.loader_killswitch)
  where p.id = p_project_id and p.deleted_at is null
  returning * into v_project;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  if p_universal_script_id is not null then
    -- Keep the universal flag in sync: exactly this script is universal.
    update public.nova_scripts s set is_universal = (s.id = p_universal_script_id)
    where s.project_id = p_project_id and s.deleted_at is null and s.is_universal <> (s.id = p_universal_script_id);
  else
    update public.nova_scripts s set is_universal = false
    where s.project_id = p_project_id and s.deleted_at is null and s.is_universal;
  end if;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_LOADER_UPDATED', 'project', p_project_id, jsonb_build_object('universal_script_id', p_universal_script_id));
  return query select v_project.loader_slug, v_project.loader_enabled, v_project.loader_killswitch, v_project.universal_script_id;
end;
$$;

-- ---------- 2. nova_update_script_routing (latent: OUT "id" vs column "id") ----------
create or replace function public.nova_update_script_routing(p_script_id uuid, p_game_id bigint, p_is_universal boolean)
returns table (id uuid, game_id bigint, is_universal boolean)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
#variable_conflict use_column
declare v_project_id uuid; v_row public.nova_scripts;
begin
  select s.project_id into v_project_id from public.nova_scripts as s where s.id = p_script_id and s.deleted_at is null;
  if not found then raise exception 'SCRIPT_NOT_FOUND'; end if;
  perform private.nova_require_project_role(v_project_id, array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]);
  if p_game_id is not null and p_game_id <= 0 then raise exception 'INVALID_GAME_ID'; end if;
  if p_game_id is not null and exists (
    select 1 from public.nova_scripts s where s.project_id = v_project_id and s.id <> p_script_id and s.game_id = p_game_id and s.deleted_at is null
  ) then raise exception 'GAME_ID_ALREADY_MAPPED'; end if;
  if coalesce(p_is_universal, false) then
    update public.nova_scripts s set is_universal = false where s.project_id = v_project_id and s.id <> p_script_id and s.is_universal and s.deleted_at is null;
    update public.nova_projects p set universal_script_id = p_script_id where p.id = v_project_id;
  else
    update public.nova_projects p set universal_script_id = null where p.id = v_project_id and p.universal_script_id = p_script_id;
  end if;
  update public.nova_scripts s set game_id = p_game_id, is_universal = coalesce(p_is_universal, false)
  where s.id = p_script_id and s.deleted_at is null returning * into v_row;
  perform private.nova_record_audit(auth.uid(), 'SCRIPT_ROUTING_UPDATED', 'script', p_script_id, jsonb_build_object('game_id', p_game_id, 'is_universal', p_is_universal));
  return query select v_row.id, v_row.game_id, v_row.is_universal;
end;
$$;

-- ---------- 3. nova_invite_project_member_by_email (latent: OUT "email"/"display_name") ----------
create or replace function public.nova_invite_project_member_by_email(p_project_id uuid, p_email text, p_role public.nova_project_role)
returns table (member_id uuid, user_id uuid, email text, display_name text, role public.nova_project_role)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
#variable_conflict use_column
declare
  v_caller_role public.nova_project_role;
  v_target_id uuid;
  v_target_email text;
  v_target_name text;
  v_owner_id uuid;
  v_row public.nova_project_members;
begin
  v_caller_role := private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  if p_role in ('OWNER','ADMIN') and v_caller_role <> 'OWNER' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if p_role = 'OWNER' then
    -- Only one OWNER semantic is enforced via last-owner guard; allow multiple owners but only existing owners can grant it.
    null;
  end if;
  if trim(coalesce(p_email,'')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_EMAIL';
  end if;
  select pr.owner_id into v_owner_id from public.nova_projects pr where pr.id = p_project_id and pr.deleted_at is null;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;

  select prof.id, prof.email, prof.display_name into v_target_id, v_target_email, v_target_name
  from public.nova_profiles as prof where lower(prof.email) = lower(trim(p_email));
  if not found then raise exception 'USER_NOT_FOUND';
  end if;
  if exists (select 1 from public.nova_project_members as m where m.project_id = p_project_id and m.user_id = v_target_id) then
    raise exception 'ALREADY_MEMBER';
  end if;
  insert into public.nova_project_members(project_id, user_id, role)
  values (p_project_id, v_target_id, p_role)
  returning * into v_row;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_MEMBER_INVITED', 'project', p_project_id, jsonb_build_object('invited_user_id', v_target_id, 'role', p_role));
  return query select v_row.id, v_target_id, v_target_email, v_target_name, v_row.role;
end;
$$;

-- ---------- 4. nova_update_project_member_role (latent: OUT "role"/"user_id") ----------
create or replace function public.nova_update_project_member_role(p_project_id uuid, p_user_id uuid, p_role public.nova_project_role)
returns table (member_id uuid, user_id uuid, role public.nova_project_role)
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
#variable_conflict use_column
declare
  v_caller_role public.nova_project_role;
  v_current public.nova_project_role;
  v_owner_id uuid;
  v_owners integer;
  v_member_id uuid;
begin
  v_caller_role := private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  select pr.owner_id into v_owner_id from public.nova_projects as pr where pr.id = p_project_id and pr.deleted_at is null;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  select m.role into v_current from public.nova_project_members as m where m.project_id = p_project_id and m.user_id = p_user_id;
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
  -- Only owners can manage owner/admin roles.
  if (v_current in ('OWNER','ADMIN') or p_role in ('OWNER','ADMIN')) and v_caller_role <> 'OWNER' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  -- Project owner row must stay OWNER.
  if p_user_id = v_owner_id and p_role <> 'OWNER' then
    raise exception 'CANNOT_DEMOTE_OWNER';
  end if;
  if v_current = 'OWNER' and p_role <> 'OWNER' then
    select count(*) into v_owners from public.nova_project_members as m where m.project_id = p_project_id and m.role = 'OWNER';
    if v_owners <= 1 then raise exception 'CANNOT_DEMOTE_LAST_OWNER'; end if;
  end if;
  update public.nova_project_members as m set role = p_role where m.project_id = p_project_id and m.user_id = p_user_id
  returning m.id into v_member_id;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_MEMBER_ROLE_UPDATED', 'project', p_project_id, jsonb_build_object('user_id', p_user_id, 'role', p_role));
  return query select m.id, m.user_id, m.role from public.nova_project_members m where m.project_id = p_project_id and m.user_id = p_user_id;
end;
$$;

-- ---------- 5. Hardening: nova_remove_project_member (returns void today; qualify anyway) ----------
create or replace function public.nova_remove_project_member(p_project_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, private
as $$
#variable_conflict use_column
declare
  v_caller_role public.nova_project_role;
  v_current public.nova_project_role;
  v_owner_id uuid;
  v_owners integer;
begin
  v_caller_role := private.nova_require_project_role(p_project_id, array['OWNER','ADMIN']::public.nova_project_role[]);
  select pr.owner_id into v_owner_id from public.nova_projects as pr where pr.id = p_project_id and pr.deleted_at is null;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  if p_user_id = v_owner_id then raise exception 'CANNOT_REMOVE_OWNER'; end if;
  if p_user_id = auth.uid() and v_caller_role = 'OWNER' then
    select count(*) into v_owners from public.nova_project_members as m where m.project_id = p_project_id and m.role = 'OWNER';
    if v_owners <= 1 then raise exception 'CANNOT_REMOVE_LAST_OWNER'; end if;
  end if;
  select m.role into v_current from public.nova_project_members as m where m.project_id = p_project_id and m.user_id = p_user_id;
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
  if v_current in ('OWNER','ADMIN') and v_caller_role <> 'OWNER' then
    raise exception 'NOT_AUTHORIZED';
  end if;
  if v_current = 'OWNER' then
    select count(*) into v_owners from public.nova_project_members as m where m.project_id = p_project_id and m.role = 'OWNER';
    if v_owners <= 1 then raise exception 'CANNOT_REMOVE_LAST_OWNER'; end if;
  end if;
  delete from public.nova_project_members as m where m.project_id = p_project_id and m.user_id = p_user_id;
  perform private.nova_record_audit(auth.uid(), 'PROJECT_MEMBER_REMOVED', 'project', p_project_id, jsonb_build_object('user_id', p_user_id));
end;
$$;

-- ---------- 6. Reward issuance (latent: OUT "expires_at" vs column) ----------
-- nova_service_issue_reward_key failed with 'column reference "expires_at" is
-- ambiguous' on the visit lookup because the WHERE clause used a bare column.
create or replace function public.nova_service_issue_reward_key(p_visit_id uuid,p_key_ciphertext text)
returns table(license_key_id uuid,script_key text,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
#variable_conflict use_column
declare v_visit public.nova_reward_visits; v_gateway public.nova_reward_gateways; v_key text; v_row public.nova_script_license_keys; v_expiry timestamptz; v_recent integer; v_owner uuid; v_plan_limit integer; v_active_keys integer;
begin
  select * into v_visit from public.nova_reward_visits as rv where rv.id=p_visit_id and rv.status='COMPLETED' and rv.expires_at>now() for update;
  if not found then raise exception 'REWARD_NOT_COMPLETED'; end if;
  select * into v_gateway from public.nova_reward_gateways as gw where gw.id=v_visit.gateway_id and gw.enabled for update;
  if cardinality(v_gateway.script_ids)=0 then raise exception 'REWARD_SCRIPT_SCOPE_EMPTY'; end if;
  select p.owner_id into v_owner from public.nova_projects p where p.id=v_gateway.project_id and p.deleted_at is null;
  select coalesce((d.limits->>'keys')::integer,0) into v_plan_limit from public.nova_profiles prof join public.nova_plan_definitions d on d.plan=prof.plan where prof.id=v_owner;
  select count(*) into v_active_keys from public.nova_script_license_keys k join public.nova_projects p on p.id=k.project_id where p.owner_id=v_owner and p.deleted_at is null and k.deleted_at is null and k.enabled and not k.revoked and (k.expires_at is null or k.expires_at>now());
  if v_plan_limit<>-1 and v_active_keys>=v_plan_limit then raise exception 'SCRIPT_KEY_LIMIT_REACHED'; end if;
  select count(*) into v_recent from public.nova_reward_issuances i where i.gateway_id=v_gateway.id and i.browser_hash=v_visit.browser_hash and i.issued_at>now()-(v_gateway.cooldown_hours*interval '1 hour');
  if v_gateway.cooldown_hours>0 and v_recent>0 then raise exception 'REWARD_COOLDOWN_ACTIVE'; end if;
  if (select count(*) from public.nova_reward_issuances i join public.nova_script_license_keys k on k.id=i.license_key_id where i.gateway_id=v_gateway.id and i.browser_hash=v_visit.browser_hash and k.enabled and not k.revoked and k.expires_at>now())>=v_gateway.max_keys_per_visitor then raise exception 'REWARD_KEY_LIMIT_REACHED'; end if;
  v_expiry:=now()+(v_gateway.key_duration_hours*interval '1 hour');
  if v_gateway.max_key_time_hours>0 then v_expiry:=least(v_expiry,now()+(v_gateway.max_key_time_hours*interval '1 hour')); end if;
  v_key:=private.nova_generate_script_license_secret();
  insert into public.nova_script_license_keys(project_id,key_prefix,secret_hash,expires_at,max_devices,note,created_by)
  values(v_gateway.project_id,substring(v_key from 1 for 21),extensions.digest(v_key,'sha256'),v_expiry,1,'Reward gateway temporary access',v_gateway.created_by) returning * into v_row;
  insert into public.nova_script_license_access(license_key_id,script_id) select v_row.id,script_id from unnest(v_gateway.script_ids) scoped(script_id);
  insert into public.nova_reward_issuances(gateway_id,visit_id,browser_hash,license_key_id,key_ciphertext,expires_at) values(v_gateway.id,v_visit.id,v_visit.browser_hash,v_row.id,p_key_ciphertext,v_expiry);
  update public.nova_reward_visits as rv set status='ISSUED' where rv.id=v_visit.id;
  return query select v_row.id,v_key,v_expiry;
end; $$;

-- ---------- 7. Reward extension (latent: same "expires_at" ambiguity) ----------
create or replace function public.nova_service_extend_reward_key(p_visit_id uuid,p_script_key text,p_key_ciphertext text)
returns table(license_key_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,extensions
as $$
#variable_conflict use_column
declare v_visit public.nova_reward_visits; v_gateway public.nova_reward_gateways; v_prior public.nova_reward_issuances; v_key public.nova_script_license_keys; v_expiry timestamptz;
begin
  select * into v_visit from public.nova_reward_visits as rv where rv.id=p_visit_id and rv.status='COMPLETED' and rv.expires_at>now() for update;
  if not found then raise exception 'REWARD_NOT_COMPLETED'; end if;
  select * into v_gateway from public.nova_reward_gateways as gw where gw.id=v_visit.gateway_id and gw.enabled and gw.allow_extensions for update;
  if not found then raise exception 'REWARD_EXTENSIONS_DISABLED'; end if;
  select * into v_prior from public.nova_reward_issuances i where i.gateway_id=v_gateway.id and i.browser_hash=v_visit.browser_hash order by i.issued_at desc limit 1;
  if not found then raise exception 'REWARD_PREVIOUS_KEY_NOT_FOUND'; end if;
  if v_gateway.cooldown_hours>0 and v_prior.issued_at>now()-(v_gateway.cooldown_hours*interval '1 hour') then raise exception 'REWARD_COOLDOWN_ACTIVE'; end if;
  select * into v_key from public.nova_script_license_keys k where k.id=v_prior.license_key_id and k.secret_hash=extensions.digest(trim(p_script_key),'sha256') and k.enabled and not k.revoked and k.deleted_at is null for update;
  if not found then raise exception 'REWARD_PREVIOUS_KEY_INVALID'; end if;
  v_expiry:=greatest(coalesce(v_key.expires_at,now()),now())+(v_gateway.key_duration_hours*interval '1 hour');
  if v_gateway.max_key_time_hours>0 then v_expiry:=least(v_expiry,now()+(v_gateway.max_key_time_hours*interval '1 hour')); end if;
  update public.nova_script_license_keys as k set expires_at=v_expiry where k.id=v_key.id;
  insert into public.nova_reward_issuances(gateway_id,visit_id,browser_hash,license_key_id,key_ciphertext,expires_at) values(v_gateway.id,v_visit.id,v_visit.browser_hash,v_key.id,p_key_ciphertext,v_expiry);
  update public.nova_reward_visits as rv set status='ISSUED' where rv.id=v_visit.id;
  return query select v_key.id,v_expiry;
end; $$;

-- ---------- 8. Re-assert grants (definitions above preserve them, but keep explicit) ----------
revoke all on function public.nova_get_project_loader(uuid) from public, anon;
revoke all on function public.nova_update_project_loader(uuid, uuid, boolean, boolean) from public, anon;
revoke all on function public.nova_update_script_routing(uuid, bigint, boolean) from public, anon;
revoke all on function public.nova_list_project_members(uuid) from public, anon;
revoke all on function public.nova_invite_project_member_by_email(uuid, text, public.nova_project_role) from public, anon;
revoke all on function public.nova_update_project_member_role(uuid, uuid, public.nova_project_role) from public, anon;
revoke all on function public.nova_remove_project_member(uuid, uuid) from public, anon;
grant execute on function public.nova_get_project_loader(uuid) to authenticated;
grant execute on function public.nova_update_project_loader(uuid, uuid, boolean, boolean) to authenticated;
grant execute on function public.nova_update_script_routing(uuid, bigint, boolean) to authenticated;
grant execute on function public.nova_list_project_members(uuid) to authenticated;
grant execute on function public.nova_invite_project_member_by_email(uuid, text, public.nova_project_role) to authenticated;
grant execute on function public.nova_update_project_member_role(uuid, uuid, public.nova_project_role) to authenticated;
grant execute on function public.nova_remove_project_member(uuid, uuid) to authenticated;
revoke all on function public.nova_service_issue_reward_key(uuid,text) from public,anon,authenticated;
revoke all on function public.nova_service_extend_reward_key(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nova_service_issue_reward_key(uuid,text) to service_role;
grant execute on function public.nova_service_extend_reward_key(uuid,text,text) to service_role;

commit;
