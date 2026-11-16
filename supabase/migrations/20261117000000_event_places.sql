-- Event places: every venue that hosts an event becomes a place to check in at, on its own. Unlike the named
-- places (libraries, parks, cafés), a venue place only counts while an event is on there, so its stamp means you
-- were at the event. Being at a named place while an event is on there counts the event too.
--   * New venues get a place (and a stamp) as soon as an event is published there (trigger on events and venues).
--   * A venue within a named place's grounds (FCPAC, the Henry Ford) uses that place instead of a second one.
--   * Checking in to an event (geofence or the host's scan) also counts its place for the day.
-- The exact rules (how close, how long) stay on the server and out of the app's copy, so they can't be gamed.

alter table places drop constraint places_kind_check;
alter table places add constraint places_kind_check check (kind in ('library', 'museum', 'park', 'cafe', 'treats', 'landmark', 'venue'));
alter table places add column venue_id bigint references venues on delete set null;
create unique index places_venue on places (venue_id) where venue_id is not null;

/** Where an event is on the map: its venue, or the building its room is in. */
create function event_point(p_event uuid, out lat double precision, out lng double precision)
language sql stable security definer set search_path = public as $$
  select b.lat, b.lng from events e join venues v on v.id = e.venue_id join venues b on b.id = coalesce(v.parent_id, v.id)
  where e.id = p_event and b.lat is not null and b.lng is not null
$$;

/** The place an event is at: the closest active place whose grounds (plus 40 m) take in its venue. */
create function event_place(p_event uuid) returns places
language sql stable security definer set search_path = public as $$
  select p.* from places p, event_point(p_event) pt
  where p.active and pt.lat is not null and meters_between(p.lat, p.lng, pt.lat, pt.lng) <= p.radius_m + 40
  order by meters_between(p.lat, p.lng, pt.lat, pt.lng) limit 1
$$;

/** An event on now (from 30 minutes before) at a place, the latest to start first; null if none. */
create function live_event_at(p places) returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from events e
  join venues v on v.id = e.venue_id join venues b on b.id = coalesce(v.parent_id, v.id)
  where e.status = 'scheduled' and e.review_status = 'published'
    and e.starts_at <= now() + interval '30 minutes'
    and (e.sessions is not null or coalesce(e.ends_at, e.starts_at + interval '3 hours') >= now())
    and b.lat is not null and meters_between(p.lat, p.lng, b.lat, b.lng) <= p.radius_m + 40
    and live_session(e.id) is not null
  order by live_session(e.id) desc, e.id limit 1
$$;

/** A place for every venue with a current or upcoming event that isn't already inside one. Safe to run any time. */
create function sync_event_places() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select distinct b.id, b.name, coalesce(nullif(b.name_ar, ''), b.name) as name_ar, coalesce(b.address, '') as address, b.lat, b.lng
    from events e
    join venues v on v.id = e.venue_id join venues b on b.id = coalesce(v.parent_id, v.id)
    where e.status = 'scheduled' and e.review_status = 'published'
      and (e.sessions is not null or coalesce(e.ends_at, e.starts_at + interval '3 hours') > now() - interval '1 day')
      and b.lat is not null and b.lng is not null
      and not exists (select 1 from places p where p.venue_id = b.id)
    order by b.id
  loop
    -- Inside a place already there (a named one, or a venue added earlier in this loop): use that one.
    continue when exists (select 1 from places p where meters_between(p.lat, p.lng, r.lat, r.lng) <= p.radius_m + 40);
    insert into places (slug, name, name_ar, kind, address, lat, lng, radius_m, sort_order, venue_id)
    values ('venue-' || r.id, r.name, r.name_ar, 'venue', r.address, r.lat, r.lng, 60, 1000, r.id)
    on conflict (slug) do nothing;
    insert into stamps (code, name, name_ar, kind, neighborhood, short, color, limited, sort_order)
    values ('place-venue-' || r.id, r.name, r.name_ar, 'place', null, 'EV', '#5FB4CC', false, 2000)
    on conflict (code) do nothing;
  end loop;
end $$;
revoke all on function sync_event_places() from public, anon, authenticated;

/** Runs after events or venue pins change; never blocks the write that fired it. */
create function sync_event_places_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform sync_event_places();
  exception when others then
    raise warning 'sync_event_places: %', sqlerrm;
  end;
  return null;
end $$;
create trigger events_sync_places after insert or update of venue_id, status, review_status, starts_at, ends_at, sessions on events
  for each statement execute function sync_event_places_trigger();
create trigger venues_sync_places after update of lat, lng, parent_id on venues
  for each statement execute function sync_event_places_trigger();

/** Count a place for today (stamp on the first visit), when someone checks in to an event there. */
create function credit_event_place(p_user uuid, p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pl places := event_place(p_event);
begin
  if pl.slug is null then return; end if;
  insert into place_visits (user_id, place_slug, started_at, last_seen_at, completed_at, day)
  values (p_user, pl.slug, now(), now(), now(), detroit_today())
  on conflict do nothing;
  perform award_stamp(p_user, 'place-' || pl.slug);
end $$;
revoke all on function credit_event_place(uuid, uuid) from public, anon, authenticated;

-- Event check-in (in the app, near the venue while it's on): also counts its place.
create or replace function check_in(p_event uuid, p_lat double precision, p_lng double precision) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  st timestamptz := live_session(p_event);
  v venues;
  teen boolean := is_teen(auth.uid());
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if st is null then return 'not_live'; end if;
  select vn.* into v from events e join venues vn on vn.id = e.venue_id where e.id = p_event;
  if v.lat is null or v.lng is null then return 'no_location'; end if;
  if p_lat is null or p_lng is null or meters_between(p_lat, p_lng, v.lat, v.lng) > 300 then return 'too_far'; end if;
  insert into check_ins (user_id, event_id, session_start, method, lat, lng)
  values (me, p_event, st, 'geofence', case when teen then null else p_lat end, case when teen then null else p_lng end)
  on conflict (user_id, event_id, session_start) do nothing;
  if not found then return 'already'; end if;
  perform award_stamp(me, coalesce(v.neighborhood, (select neighborhood from venues where id = v.parent_id)));
  perform award_stamp(me, active_theme() ->> 'stamp_code');
  perform credit_event_place(me, p_event);
  return 'ok';
end $$;

-- The host's door scan: also counts the place.
create or replace function host_check_in(p_event uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who uuid;
  st timestamptz := live_session(p_event);
  v venues;
begin
  if host_role(p_event) is null then raise exception 'not allowed'; end if;
  if st is null then return jsonb_build_object('result', 'not_live'); end if;
  select s.user_id into who from saved_events s
  where s.event_id = p_event and checkin_code(s.user_id, p_event) = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if who is null then return jsonb_build_object('result', 'invalid'); end if;
  insert into check_ins (user_id, event_id, session_start, method) values (who, p_event, st, 'ticket_scan')
  on conflict (user_id, event_id, session_start) do nothing;
  if not found then return jsonb_build_object('result', 'already', 'person', person_json(who)); end if;
  select vn.* into v from events e join venues vn on vn.id = e.venue_id where e.id = p_event;
  perform award_stamp(who, coalesce(v.neighborhood, (select neighborhood from venues where id = v.parent_id)));
  perform award_stamp(who, active_theme() ->> 'stamp_code');
  perform credit_event_place(who, p_event);
  return jsonb_build_object('result', 'ok', 'person', person_json(who));
end $$;

/**
 * Places to check in at, nearest first: every named place, plus event venues while an event is on there.
 * Each carries the event on there now ({ id, title }) or null.
 */
create or replace function nearby_places(p_lat double precision default null, p_lng double precision default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'name_ar', name_ar, 'kind', kind, 'address', address,
           'lat', lat, 'lng', lng, 'meters', m,
           'event', (select jsonb_build_object('id', e.id, 'title', e.title) from events e where e.id = x.ev),
           'visits', (select count(*) from place_visits v where v.place_slug = x.slug and v.user_id = auth.uid() and v.completed_at is not null),
           'visited_today', exists (select 1 from place_visits v where v.place_slug = x.slug and v.user_id = auth.uid() and v.completed_at is not null
                                    and v.day = detroit_today()))
         order by x.ev is null, m nulls last, sort_order), '[]')
  from (
    select p.*, live_event_at(p) as ev, case when p_lat is null then null else round(place_distance(p, p_lat, p_lng, 0))::int end as m
    from places p where p.active
  ) x
  where x.kind <> 'venue' or x.ev is not null
$$;

/**
 * One location reading at a place. Same states as before, plus:
 *   closed     an event venue with nothing on right now (it only counts during an event)
 * When the visit counts and an event is on there, the event counts as attended too.
 */
create or replace function place_ping(p_place text, p_lat double precision, p_lng double precision, p_acc double precision default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pl places;
  v place_visits;
  today date := detroit_today();
  ev uuid;
  left_s int;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if is_banned(me) then raise exception 'banned'; end if;
  select * into pl from places where slug = p_place and active;
  if pl.slug is null then raise exception 'not found'; end if;
  if exists (select 1 from place_visits where user_id = me and place_slug = p_place and day = today and completed_at is not null) then
    return jsonb_build_object('state', 'already');
  end if;
  ev := live_event_at(pl);
  if pl.kind = 'venue' and ev is null then
    delete from place_visits where user_id = me and place_slug = p_place and completed_at is null;
    return jsonb_build_object('state', 'closed');
  end if;
  if place_distance(pl, p_lat, p_lng, p_acc) > 15 then
    delete from place_visits where user_id = me and place_slug = p_place and completed_at is null;
    return jsonb_build_object('state', 'far', 'meters', round(place_distance(pl, p_lat, p_lng, p_acc))::int);
  end if;
  delete from place_visits where user_id = me and completed_at is null and place_slug <> p_place;
  select * into v from place_visits where user_id = me and place_slug = p_place and completed_at is null order by started_at desc limit 1;
  if v.id is null or v.last_seen_at < now() - interval '10 minutes' then
    delete from place_visits where user_id = me and place_slug = p_place and completed_at is null;
    insert into place_visits (user_id, place_slug) values (me, p_place);
    return jsonb_build_object('state', 'started', 'seconds_left', 300);
  end if;
  if v.started_at <= now() - interval '5 minutes' then
    update place_visits set completed_at = now(), last_seen_at = now(), day = today where id = v.id;
    perform award_stamp(me, 'place-' || p_place);
    if ev is not null then
      insert into check_ins (user_id, event_id, session_start, method) values (me, ev, live_session(ev), 'geofence')
      on conflict (user_id, event_id, session_start) do nothing;
      perform award_stamp(me, active_theme() ->> 'stamp_code');
    end if;
    return jsonb_build_object('state', 'done');
  end if;
  update place_visits set last_seen_at = now() where id = v.id;
  left_s := ceil(extract(epoch from (v.started_at + interval '5 minutes' - now())))::int;
  return jsonb_build_object('state', 'waiting', 'seconds_left', greatest(left_s, 1));
end $$;

revoke all on function event_point(uuid) from public, anon, authenticated;
revoke all on function event_place(uuid) from public, anon, authenticated;
revoke all on function live_event_at(places) from public, anon, authenticated;

-- Passport: named places always show (locked until visited); event venue stamps show once earned.
-- "Places" is visited out of the named places plus the event venues you've been to.
create or replace function my_passport() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select * from check_ins where user_id = auth.uid()),
  visits as (select * from place_visits where user_id = auth.uid() and completed_at is not null),
  months as (
    select distinct date_trunc('month', at at time zone 'America/Detroit') m from mine
    union select distinct date_trunc('month', completed_at at time zone 'America/Detroit') from visits
  ),
  streak as (
    select count(*) as n from (
      select m, row_number() over (order by m desc) as k from months
      where m <= date_trunc('month', now() at time zone 'America/Detroit')
    ) x
    where x.m = date_trunc('month', now() at time zone 'America/Detroit') - ((x.k - 1) || ' months')::interval
       or x.m = date_trunc('month', now() at time zone 'America/Detroit') - (x.k || ' months')::interval
  ),
  board as (
    select u.id, month_points(u.id) as pts
    from (select distinct user_id as id from check_ins where at >= date_trunc('month', now())
          union select distinct user_id from user_stamps where earned_at >= date_trunc('month', now())
          union select distinct user_id from place_visits where completed_at >= date_trunc('month', now())) u
    join profiles p on p.id = u.id
    where not p.leaderboard_opt_out and not is_teen(u.id) and p.username is not null
      and not blocked_between(auth.uid(), u.id)
  ),
  ranked as (select id, pts, rank() over (order by pts desc) as place from board where pts > 0)
  select jsonb_build_object(
    'events', (select count(*) from mine),
    'places', (select count(distinct place_slug) from visits),
    'place_visits', (select count(*) from visits),
    'places_total', (select count(*) from places where active and kind <> 'venue')
                  + (select count(distinct v.place_slug) from visits v join places p on p.slug = v.place_slug where p.kind = 'venue'),
    'streak_months', (select n from streak),
    'stamps', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'name_ar', s.name_ar, 'kind', s.kind, 'short', s.short,
                 'color', s.color, 'limited', s.limited, 'earned_at', us.earned_at,
                 'visits', case when s.kind = 'place' then (select count(*) from visits v where 'place-' || v.place_slug = s.code) end)
               order by us.earned_at is null, s.sort_order)
               from stamps s left join user_stamps us on us.stamp_code = s.code and us.user_id = auth.uid()
               where (s.kind = 'place' and exists (select 1 from places p where 'place-' || p.slug = s.code and p.active and p.kind <> 'venue'))
                  or (s.kind <> 'neighborhood' and us.user_id is not null)
                  or s.code = (active_theme() ->> 'stamp_code')), '[]'),
    'leaderboard', coalesce((select jsonb_agg(person_json(r.id) || jsonb_build_object('pts', r.pts, 'place', r.place, 'me', r.id = auth.uid(),
                 'friend', are_friends(auth.uid(), r.id)) order by r.place, r.id)
               from (select * from ranked order by place, id limit 10) r), '[]'),
    'my_place', (select place from ranked where id = auth.uid()),
    'my_pts', month_points(auth.uid()),
    'opted_out', (select leaderboard_opt_out from profiles where id = auth.uid())
  )
$$;

-- Venues with events today get their places now.
select sync_event_places();
