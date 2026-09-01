begin;
create index if not exists nova_reward_gateways_created_by_idx on public.nova_reward_gateways(created_by);
create index if not exists nova_reward_issuances_license_key_idx on public.nova_reward_issuances(license_key_id);

create or replace function public.nova_service_extend_reward_key(p_visit_id uuid,p_script_key text,p_key_ciphertext text)
returns table(license_key_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,extensions
as $$
declare v_visit public.nova_reward_visits; v_gateway public.nova_reward_gateways; v_prior public.nova_reward_issuances; v_key public.nova_script_license_keys; v_expiry timestamptz;
begin
  select * into v_visit from public.nova_reward_visits where id=p_visit_id and status='COMPLETED' and expires_at>now() for update;
  if not found then raise exception 'REWARD_NOT_COMPLETED'; end if;
  select * into v_gateway from public.nova_reward_gateways where id=v_visit.gateway_id and enabled and allow_extensions for update;
  if not found then raise exception 'REWARD_EXTENSIONS_DISABLED'; end if;
  select * into v_prior from public.nova_reward_issuances i where i.gateway_id=v_gateway.id and i.browser_hash=v_visit.browser_hash order by i.issued_at desc limit 1;
  if not found then raise exception 'REWARD_PREVIOUS_KEY_NOT_FOUND'; end if;
  if v_gateway.cooldown_hours>0 and v_prior.issued_at>now()-(v_gateway.cooldown_hours*interval '1 hour') then raise exception 'REWARD_COOLDOWN_ACTIVE'; end if;
  select * into v_key from public.nova_script_license_keys k where k.id=v_prior.license_key_id and k.secret_hash=extensions.digest(trim(p_script_key),'sha256') and k.enabled and not k.revoked and k.deleted_at is null for update;
  if not found then raise exception 'REWARD_PREVIOUS_KEY_INVALID'; end if;
  v_expiry:=greatest(coalesce(v_key.expires_at,now()),now())+(v_gateway.key_duration_hours*interval '1 hour');
  if v_gateway.max_key_time_hours>0 then v_expiry:=least(v_expiry,now()+(v_gateway.max_key_time_hours*interval '1 hour')); end if;
  update public.nova_script_license_keys set expires_at=v_expiry where id=v_key.id;
  insert into public.nova_reward_issuances(gateway_id,visit_id,browser_hash,license_key_id,key_ciphertext,expires_at) values(v_gateway.id,v_visit.id,v_visit.browser_hash,v_key.id,p_key_ciphertext,v_expiry);
  update public.nova_reward_visits set status='ISSUED' where id=v_visit.id;
  return query select v_key.id,v_expiry;
end; $$;

revoke all on function public.nova_service_extend_reward_key(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nova_service_extend_reward_key(uuid,text,text) to service_role;
commit;
