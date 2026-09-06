begin;

-- Expand keysystem / reward providers from 3 to 9.
-- Providers: Linkvertise, LootLabs, Cuty.io, Shrtfly, Work.ink,
-- Lockr.net, EarnPaste, LinkUnlocker, SafelinkU.
-- Verification itself lives in the nova-reward edge function (server-side);
-- this migration only widens the allowed provider set so steps can be saved.

alter table public.nova_reward_steps drop constraint if exists nova_reward_steps_provider_check;
alter table public.nova_reward_steps
  add constraint nova_reward_steps_provider_check
  check (provider in (
    'LINKVERTISE',
    'LOOTLABS',
    'CUTY_IO',
    'SHRTFLY',
    'WORKINK',
    'LOCKR',
    'EARNPASTE',
    'LINKUNLOCKER',
    'SAFELINKU'
  ));

create or replace function public.nova_service_save_reward_step(
  p_actor_id uuid,p_gateway_id uuid,p_step_id uuid,p_position integer,p_name text,p_provider text,p_provider_url text,
  p_credential_ciphertext text,p_callback_secret_hash_hex text,p_enabled boolean
)
returns table(id uuid,step_position integer,updated_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,private,extensions
as $$
declare v_project uuid; v_step public.nova_reward_steps; v_provider text:=upper(trim(coalesce(p_provider,''))); v_callback_hash bytea;
begin
  select g.project_id into v_project from public.nova_reward_gateways g where g.id=p_gateway_id;
  if not found then raise exception 'REWARD_GATEWAY_NOT_FOUND'; end if;
  if private.nova_project_role(v_project,p_actor_id) not in ('OWNER','ADMIN','DEVELOPER') then raise exception 'PROJECT_ACCESS_DENIED'; end if;
  if p_position not between 1 and 20 or char_length(trim(coalesce(p_name,''))) not between 2 and 80 or v_provider not in ('LINKVERTISE','LOOTLABS','CUTY_IO','SHRTFLY','WORKINK','LOCKR','EARNPASTE','LINKUNLOCKER','SAFELINKU') or coalesce(p_provider_url,'') !~ '^https://' then raise exception 'INVALID_REWARD_STEP'; end if;
  if p_callback_secret_hash_hex is not null then begin v_callback_hash:=decode(p_callback_secret_hash_hex,'hex'); exception when others then raise exception 'INVALID_CALLBACK_SECRET'; end; if octet_length(v_callback_hash)<>32 then raise exception 'INVALID_CALLBACK_SECRET'; end if; end if;
  if p_step_id is null then
    insert into public.nova_reward_steps(gateway_id,position,name,provider,provider_url,credential_ciphertext,callback_secret_hash,enabled)
    values(p_gateway_id,p_position,trim(p_name),v_provider,trim(p_provider_url),p_credential_ciphertext,v_callback_hash,coalesce(p_enabled,true)) returning * into v_step;
  else
    update public.nova_reward_steps s set position=p_position,name=trim(p_name),provider=v_provider,provider_url=trim(p_provider_url),credential_ciphertext=coalesce(p_credential_ciphertext,s.credential_ciphertext),callback_secret_hash=coalesce(v_callback_hash,s.callback_secret_hash),enabled=coalesce(p_enabled,true)
    where s.id=p_step_id and s.gateway_id=p_gateway_id returning * into v_step;
    if not found then raise exception 'REWARD_STEP_NOT_FOUND'; end if;
  end if;
  perform private.nova_record_audit(p_actor_id,'REWARD_STEP_SAVED','reward_step',v_step.id,jsonb_build_object('gateway_id',p_gateway_id,'provider',v_provider));
  return query select v_step.id,v_step.position,v_step.updated_at;
end; $$;

revoke all on function public.nova_service_save_reward_step(uuid,uuid,uuid,integer,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.nova_service_save_reward_step(uuid,uuid,uuid,integer,text,text,text,text,text,boolean) to service_role;

commit;
