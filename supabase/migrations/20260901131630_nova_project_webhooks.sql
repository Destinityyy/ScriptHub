begin;
alter table public.nova_projects add column if not exists webhooks_enabled boolean not null default false,
  add column if not exists logs_webhook_url text check(logs_webhook_url is null or (logs_webhook_url ~ '^https://' and char_length(logs_webhook_url)<=1000)),
  add column if not exists alert_webhook_url text check(alert_webhook_url is null or (alert_webhook_url ~ '^https://' and char_length(alert_webhook_url)<=1000));

create or replace function public.nova_get_project_webhooks(p_project_id uuid)
returns table(webhooks_enabled boolean,logs_webhook_url text,alert_webhook_url text)
language plpgsql stable security definer set search_path=pg_catalog,public,private
as $$ begin perform private.nova_require_project_role(p_project_id,array['OWNER','ADMIN','DEVELOPER']::public.nova_project_role[]); return query select p.webhooks_enabled,p.logs_webhook_url,p.alert_webhook_url from public.nova_projects p where p.id=p_project_id and p.deleted_at is null; end; $$;

create or replace function public.nova_update_project_webhooks(p_project_id uuid,p_enabled boolean,p_logs_webhook_url text,p_alert_webhook_url text)
returns table(webhooks_enabled boolean,logs_webhook_url text,alert_webhook_url text)
language plpgsql security definer set search_path=pg_catalog,public,private
as $$
declare v_project public.nova_projects;
begin
  perform private.nova_require_project_role(p_project_id,array['OWNER','ADMIN']::public.nova_project_role[]);
  if nullif(trim(coalesce(p_logs_webhook_url,'')),'') is not null and trim(p_logs_webhook_url) !~ '^https://' then raise exception 'INVALID_LOGS_WEBHOOK'; end if;
  if nullif(trim(coalesce(p_alert_webhook_url,'')),'') is not null and trim(p_alert_webhook_url) !~ '^https://' then raise exception 'INVALID_ALERT_WEBHOOK'; end if;
  update public.nova_projects p set webhooks_enabled=coalesce(p_enabled,false),logs_webhook_url=nullif(trim(coalesce(p_logs_webhook_url,'')),''),alert_webhook_url=nullif(trim(coalesce(p_alert_webhook_url,'')),'') where p.id=p_project_id and p.deleted_at is null returning * into v_project;
  if not found then raise exception 'PROJECT_NOT_FOUND'; end if;
  perform private.nova_record_audit(auth.uid(),'PROJECT_WEBHOOKS_UPDATED','project',p_project_id,jsonb_build_object('enabled',v_project.webhooks_enabled));
  return query select v_project.webhooks_enabled,v_project.logs_webhook_url,v_project.alert_webhook_url;
end; $$;

revoke all on function public.nova_get_project_webhooks(uuid),public.nova_update_project_webhooks(uuid,boolean,text,text) from public,anon;
grant execute on function public.nova_get_project_webhooks(uuid),public.nova_update_project_webhooks(uuid,boolean,text,text) to authenticated;
commit;
