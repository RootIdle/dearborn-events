-- City alert notifications. Planned ones (siren tests, Election Day, closures) are scheduled on each phone
-- for the exact moment (app/src/lib/city-alerts.ts), so the app needs upcoming alerts ahead of time; the
-- public can otherwise only read alerts that are showing now. Unplanned urgent ones (snow emergency, boil
-- water) are pushed by ingest/src/notify.ts as soon as they appear (kind 'city_alert').

-- Reviewed alerts for upcoming city events in the next 5 weeks, with the event's own time.
create or replace function upcoming_city_alerts()
returns table (id uuid, title text, title_ar text, priority text, starts_at timestamptz, all_day boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.title, e.title_ar, a.priority, e.starts_at, e.all_day
  from alerts a
  join events e on e.id = a.event_id
  where a.reviewed_at is not null
    and a.expires_at > now()
    and e.starts_at > now() - interval '1 day'
    and e.starts_at < now() + interval '35 days'
    and e.status = 'scheduled'
    and e.removed_at is null
  order by e.starts_at;
$$;
revoke all on function upcoming_city_alerts() from public;
grant execute on function upcoming_city_alerts() to anon, authenticated;

alter table notification_log drop constraint notification_log_kind_check;
alter table notification_log add constraint notification_log_kind_check check (kind in ('new_events', 'update', 'reminder', 'announcement', 'on_sale', 'city_alert'));
