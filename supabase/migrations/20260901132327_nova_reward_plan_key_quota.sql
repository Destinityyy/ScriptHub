begin;
create or replace function public.nova_service_issue_reward_key(p_visit_id uuid,p_key_ciphertext text)
returns table(license_key_id uuid,script_key text,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_visit public.nova_reward_visits; v_gateway public.nova_reward_gateways; v_key text; v_row public.nova_script_license_keys; v_expiry timestamptz; v_recent integer; v_owner uuid; v_plan_limit integer; v_active_keys integer;
begin
  select * into v_visit from public.nova_reward_visits where id=p_visit_id and status='COMPLETED' and expires_at>now() for update;
  if not found then raise exception 'REWARD_NOT_COMPLETED'; end if;
  select * into v_gateway from public.nova_reward_gateways where id=v_visit.gateway_id and enabled for update;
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
  update public.nova_reward_visits set status='ISSUED' where id=v_visit.id;
  return query select v_row.id,v_key,v_expiry;
end; $$;
revoke all on function public.nova_service_issue_reward_key(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_service_issue_reward_key(uuid,text) to service_role;
commit;
