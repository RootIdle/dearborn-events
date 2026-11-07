-- Insights: new devices (phones opening the app for the first time, close to installs), live instead of
-- App Store Connect's 1-2 day delay. Admin only, like the rest of Insights.

create or replace function admin_insights(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v jsonb;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  with first_seen as (select device_id, min(day) as day from app_activity group by device_id),
  days as (select d::date as day from generate_series(p_from, p_to, interval '1 day') d)
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'signups', (select count(*) from auth.users where (created_at at time zone 'America/Detroit')::date between p_from and p_to),
      'active_devices', (select count(distinct device_id) from app_activity where day between p_from and p_to),
      'new_devices', (select count(*) from first_seen where day between p_from and p_to),
      'active_users', (select count(*) from profiles where (last_active_at at time zone 'America/Detroit')::date between p_from and p_to),
      'likes', (select count(*) from event_likes where (created_at at time zone 'America/Detroit')::date between p_from and p_to),
      'saves', (select count(*) from saved_events where (created_at at time zone 'America/Detroit')::date between p_from and p_to),
      'going', (select count(*) from saved_events where status = 'going' and (updated_at at time zone 'America/Detroit')::date between p_from and p_to),
      'submissions', (select count(*) from event_submissions where (created_at at time zone 'America/Detroit')::date between p_from and p_to)
    ),
    'today', jsonb_build_object(
      'active_devices', (select count(*) from app_activity where day = (now() at time zone 'America/Detroit')::date),
      'new_devices', (select count(*) from first_seen where day = (now() at time zone 'America/Detroit')::date),
      'active_7', (select count(distinct device_id) from app_activity where day > (now() at time zone 'America/Detroit')::date - 7),
      'active_30', (select count(distinct device_id) from app_activity where day > (now() at time zone 'America/Detroit')::date - 30)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'active', (select count(*) from app_activity a where a.day = d.day),
        'new', (select count(*) from first_seen f where f.day = d.day),
        'signups', (select count(*) from auth.users u where (u.created_at at time zone 'America/Detroit')::date = d.day),
        'likes', (select count(*) from event_likes l where (l.created_at at time zone 'America/Detroit')::date = d.day)
      ) order by d.day) from days d
    ),
    'top_liked', (
      select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select e.id, e.title, e.starts_at, count(l.*) as likes
        from event_likes l join events e on e.id = l.event_id
        where (l.created_at at time zone 'America/Detroit')::date between p_from and p_to
        group by e.id order by count(l.*) desc, e.starts_at limit 10
      ) t
    ),
    'top_saved', (
      select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select e.id, e.title, e.starts_at, count(s.*) as saves, count(s.*) filter (where s.status = 'going') as going
        from saved_events s join events e on e.id = s.event_id
        where (s.created_at at time zone 'America/Detroit')::date between p_from and p_to
        group by e.id order by count(s.*) desc, e.starts_at limit 10
      ) t
    )
  ) into v;
  return v;
end;
$$;
revoke all on function admin_insights(date, date) from public, anon;
grant execute on function admin_insights(date, date) to authenticated;
