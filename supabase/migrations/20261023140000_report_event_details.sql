-- The organizer's results page shows which event it's about: end time, all-day flag, venue name and status too.

create or replace function promotion_report_for(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with p as (select * from promotions where id = p_id),
  ev as (select e.* from events e join p on p.event_id = e.id),
  days as (
    select d::date as day from p, generate_series(p.starts_on, least(p.ends_on, (now() at time zone 'America/Detroit')::date), interval '1 day') d
  ),
  daily as (
    select days.day,
      count(*) filter (where pe.kind = 'impression') as views,
      count(*) filter (where pe.kind = 'tap') as taps,
      count(*) filter (where pe.kind = 'ticket') as tickets
    from days left join promotion_events pe on pe.promotion_id = p_id and pe.day = days.day
    group by days.day order by days.day
  )
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'package', p.package, 'status', p.status,
    'starts_on', p.starts_on, 'ends_on', p.ends_on, 'organization', p.organization,
    'event', (select jsonb_build_object('id', ev.id, 'title', ev.title, 'starts_at', ev.starts_at, 'ends_at', ev.ends_at, 'all_day', ev.all_day, 'location', ev.location_text, 'venue', (select name from venues where id = ev.venue_id), 'image_url', ev.image_url, 'status', ev.status) from ev),
    'totals', jsonb_build_object(
      'views', (select count(*) from promotion_events where promotion_id = p_id and kind = 'impression'),
      'people', (select count(distinct device_id) from promotion_events where promotion_id = p_id and kind = 'impression'),
      'taps', (select count(*) from promotion_events where promotion_id = p_id and kind = 'tap'),
      'tickets', (select count(*) from promotion_events where promotion_id = p_id and kind = 'ticket'),
      'saves', (select count(*) from saved_events s where s.event_id = p.event_id and s.updated_at::date between p.starts_on and p.ends_on),
      'going', (select count(*) from saved_events s where s.event_id = p.event_id and s.status = 'going'),
      'likes', (select count(*) from event_likes l where l.event_id = p.event_id and l.created_at::date between p.starts_on and p.ends_on)
    ),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'views', views, 'taps', taps, 'tickets', tickets)), '[]') from daily)
  ) from p;
$$;
