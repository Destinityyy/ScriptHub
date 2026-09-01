begin;

drop function if exists public.nova_validate_loader_request(text,text,text,text);

revoke all on function public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer) from public,anon,authenticated;
revoke all on function public.nova_begin_loader_challenge(text,text,text,text,bigint,text) from public,anon,authenticated;
revoke all on function public.nova_exchange_loader_challenge(uuid,text,text) from public,anon,authenticated;
revoke all on function public.nova_consume_execution_session(uuid,text) from public,anon,authenticated;

grant execute on function public.nova_record_protected_build(uuid,uuid,text,text,integer,jsonb,text,text,integer) to service_role;
grant execute on function public.nova_begin_loader_challenge(text,text,text,text,bigint,text) to service_role;
grant execute on function public.nova_exchange_loader_challenge(uuid,text,text) to service_role;
grant execute on function public.nova_consume_execution_session(uuid,text) to service_role;

commit;
