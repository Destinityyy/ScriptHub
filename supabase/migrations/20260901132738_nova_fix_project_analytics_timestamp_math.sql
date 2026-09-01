begin;

create or replace function public.nova_get_project_analytics(p_project_id uuid)
returns table (period_date date, requests bigint, successes bigint, failures bigint, active_devices bigint)
language plpgsql stable security definer set search_path = pg_catalog, public, private
as $$
begin
  perform private.nova_require_project_role(p_project_id, array['OWNER','ADMIN','DEVELOPER','ANALYST','SUPPORT']::public.nova_project_role[]);
  return query
  with days as (
    select day_start, day_start::date as period_date, day_start + interval '1 day' as day_end
    from generate_series(
      current_date::timestamptz - interval '13 days',
      current_date::timestamptz,
      interval '1 day'
    ) as generated(day_start)
  )
  select d.period_date,
    coalesce(count(e.id),0)::bigint,
    coalesce(count(e.id) filter (where e.event_type='SUCCESS'),0)::bigint,
    coalesce(count(e.id) filter (where e.event_type='FAILED'),0)::bigint,
    (select count(distinct ld.device_hash)::bigint
     from public.nova_loader_devices as ld
     join public.nova_scripts as ds on ds.id=ld.script_id
     where ds.project_id=p_project_id and ld.last_seen_at >= d.day_start)
  from days as d
  left join public.nova_loader_events as e
    on e.project_id=p_project_id
   and e.created_at >= d.day_start
   and e.created_at < d.day_end
  group by d.period_date, d.day_start
  order by d.period_date;
end;
$$;

revoke all on function public.nova_get_project_analytics(uuid) from public, anon;
grant execute on function public.nova_get_project_analytics(uuid) to authenticated;

commit;
