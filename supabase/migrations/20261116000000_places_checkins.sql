-- Places to check in at (Passport). Named points of interest across Dearborn (libraries, museums, parks, the ice
-- rink, cafés and treat shops) replace the vague neighborhood stamps ("South End", "Downtown").
-- A place counts once you've been within 50 ft (15 m) of its property for at least 5 minutes:
--   start  the app sends one location reading when you're there; the server checks the distance
--   finish 5+ minutes later, a second reading still within range (and no reading outside it in between)
-- Locations are only compared, never stored. One visit per place per day; each place's stamp on the first visit.
-- Coordinates: OpenStreetMap (Nov 2026), or the US Census geocoder for shops not on it. radius_m is about half
-- the property's size, so "within 50 ft of the property" is radius_m + 15 m from its center.

alter table stamps drop constraint stamps_kind_check;
alter table stamps add constraint stamps_kind_check check (kind in ('neighborhood', 'season', 'holiday', 'milestone', 'place'));

create table places (
  slug text primary key check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  name_ar text not null,
  kind text not null check (kind in ('library', 'museum', 'park', 'cafe', 'treats', 'landmark')),
  address text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null check (radius_m between 5 and 400),
  active boolean not null default true,
  sort_order int not null default 0
);
alter table places enable row level security;
create policy "public read" on places for select using (active);
create policy "admin all" on places for all to authenticated using (is_admin()) with check (is_admin());

create table place_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  place_slug text not null references places on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  completed_at timestamptz,
  -- The Dearborn day it counted for (one per place per day).
  day date
);
create unique index place_visits_daily on place_visits (user_id, place_slug, day) where completed_at is not null;
create index place_visits_user on place_visits (user_id, started_at desc);
alter table place_visits enable row level security;
create policy "own rows" on place_visits for select to authenticated using (user_id = auth.uid());

insert into places (slug, name, name_ar, kind, address, lat, lng, radius_m, sort_order) values
  -- Libraries
  ('henry-ford-centennial-library', 'Henry Ford Centennial Library', 'مكتبة هنري فورد المئوية', 'library', '16301 Michigan Ave', 42.31316, -83.20270, 40, 10),
  ('bryant-library', 'Bryant Branch Library', 'مكتبة براينت', 'library', '22100 Michigan Ave', 42.30600, -83.24661, 30, 11),
  ('esper-library', 'Esper Branch Library', 'مكتبة إسبر', 'library', '12929 W Warren Ave', 42.34412, -83.17009, 25, 12),
  -- Museums and landmarks
  ('arab-american-national-museum', 'Arab American National Museum', 'المتحف العربي الأمريكي الوطني', 'museum', '13624 Michigan Ave', 42.32226, -83.17665, 35, 20),
  ('the-henry-ford', 'Henry Ford Museum', 'متحف هنري فورد', 'museum', '20900 Oakwood Blvd', 42.30361, -83.23409, 120, 21),
  ('greenfield-village', 'Greenfield Village', 'قرية غرينفيلد', 'museum', '20900 Oakwood Blvd', 42.30459, -83.22599, 250, 22),
  ('dearborn-historical-museum', 'Dearborn Historical Museum', 'متحف ديربورن التاريخي', 'museum', '21950 Michigan Ave', 42.30670, -83.24383, 30, 23),
  ('ford-community-center', 'Ford Community & Performing Arts Center', 'مركز فورد المجتمعي والفنون', 'landmark', '15801 Michigan Ave', 42.31399, -83.19710, 80, 24),
  ('dearborn-ice-skating-center', 'Dearborn Ice Skating Center', 'مركز ديربورن للتزلج على الجليد', 'landmark', '14900 Ford Rd', 42.33036, -83.18935, 50, 25),
  -- Parks
  ('peace-park-west', 'Dearborn Peace Park West', 'حديقة السلام الغربية', 'park', '22271 West Village Dr', 42.30409, -83.24862, 40, 30),
  ('peace-park-east', 'Dearborn Peace Park East', 'حديقة السلام الشرقية', 'park', 'Michigan Ave at Schaefer Rd', 42.32128, -83.17763, 30, 31),
  ('ford-woods-park', 'Ford Woods Park', 'حديقة فورد وودز', 'park', '15801 Ford Rd', 42.33121, -83.19296, 250, 32),
  ('ford-field-park', 'Ford Field Park', 'حديقة فورد فيلد', 'park', '22051 Park St', 42.31047, -83.24747, 200, 33),
  ('levagood-park', 'Levagood Park', 'حديقة ليفاغود', 'park', '24770 Kingsbury St', 42.31776, -83.27928, 150, 34),
  ('crowley-park', 'Crowley Park', 'حديقة كراولي', 'park', '25300 Cherry Hill St', 42.29258, -83.28237, 150, 35),
  ('hemlock-park', 'Hemlock Park', 'حديقة هيملوك', 'park', 'Hemlock St at Kendal St', 42.33293, -83.17388, 80, 36),
  -- Cafés
  ('qahwah-house', 'Qahwah House', 'قهوة هاوس', 'cafe', '6655 Schaefer Rd', 42.34002, -83.17686, 20, 40),
  ('qargo-coffee', 'Qargo Coffee', 'قارغو كوفي', 'cafe', '22000 Michigan Ave', 42.30625, -83.24463, 20, 41),
  ('monday-coffee-club', 'Monday Coffee Club', 'مونداي كوفي كلوب', 'cafe', '23440 Michigan Ave', 42.30189, -83.26441, 20, 42),
  ('hashems-roastery', 'Hashem''s Roastery', 'محمصة هاشم', 'cafe', '13041 W Warren Ave', 42.34391, -83.17175, 25, 43),
  -- Treats and bites
  ('treat-you-batter', 'Treat You Batter', 'تريت يو باتر', 'treats', '1021 Mason St', 42.30560, -83.24590, 25, 50),
  ('tuhamas', 'Tuhama''s', 'تهامة', 'treats', '10613 W Warren Ave', 42.34425, -83.16481, 25, 51),
  ('shatila-bakery', 'Shatila Bakery', 'حلويات شاتيلا', 'treats', '14300 W Warren Ave', 42.34410, -83.18320, 25, 52),
  ('the-custard-co', 'The Custard Co.', 'ذا كاستارد كو', 'treats', '2801 Monroe St', 42.29214, -83.25011, 20, 53),
  ('iversens-bakery', 'Iversen''s Bakery', 'مخبز آيفرسن', 'treats', '22041 W Outer Dr', 42.28541, -83.23312, 20, 54);

-- A stamp per place (its color by kind), collected on the first visit.
insert into stamps (code, name, name_ar, kind, neighborhood, short, color, limited, sort_order)
select 'place-' || slug, name, name_ar, 'place', null,
  case kind when 'library' then 'LB' when 'museum' then 'MU' when 'park' then 'PK' when 'cafe' then 'CF' when 'treats' then 'TR' else 'LM' end,
  case kind when 'library' then '#8CC8FF' when 'museum' then '#B8A4FF' when 'park' then '#7BD389' when 'cafe' then '#F2B279' when 'treats' then '#FF7AB6' else '#FFC145' end,
  false, 100 + sort_order
from places;

/** How far (m) a reading is from a place's property, after GPS slack (up to 20 m of the reported accuracy). */
create function place_distance(p places, p_lat double precision, p_lng double precision, p_acc double precision) returns double precision
language sql immutable as $$
  select greatest(0, meters_between(p.lat, p.lng, p_lat, p_lng) - p.radius_m - least(greatest(coalesce(p_acc, 0), 0), 20))
$$;

/** Places with how far each is (nearest first). With no location, all of them in their order. Everyone can read. */
create function nearby_places(p_lat double precision default null, p_lng double precision default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'name_ar', name_ar, 'kind', kind, 'address', address,
           'lat', lat, 'lng', lng, 'meters', m,
           'visits', (select count(*) from place_visits v where v.place_slug = x.slug and v.user_id = auth.uid() and v.completed_at is not null),
           'visited_today', exists (select 1 from place_visits v where v.place_slug = x.slug and v.user_id = auth.uid() and v.completed_at is not null
                                    and v.day = (now() at time zone 'America/Detroit')::date))
         order by m nulls last, sort_order), '[]')
  from (
    select p.*, case when p_lat is null then null else round(place_distance(p, p_lat, p_lng, 0))::int end as m
    from places p where p.active
  ) x
$$;

/**
 * One location reading at a place. Returns the state:
 *   far        not within 50 ft of it (an open visit there starts over)
 *   started    the 5 minutes start now
 *   waiting    still there; { seconds_left }
 *   done       5 minutes reached: counted for today (stamp on the first visit)
 *   already    already counted there today
 */
create function place_ping(p_place text, p_lat double precision, p_lng double precision, p_acc double precision default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pl places;
  v place_visits;
  today date := (now() at time zone 'America/Detroit')::date;
  left_s int;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if is_banned(me) then raise exception 'banned'; end if;
  select * into pl from places where slug = p_place and active;
  if pl.slug is null then raise exception 'not found'; end if;
  if exists (select 1 from place_visits where user_id = me and place_slug = p_place and day = today and completed_at is not null) then
    return jsonb_build_object('state', 'already');
  end if;
  -- Out of range: whatever was open there is gone.
  if place_distance(pl, p_lat, p_lng, p_acc) > 15 then
    delete from place_visits where user_id = me and place_slug = p_place and completed_at is null;
    return jsonb_build_object('state', 'far', 'meters', round(place_distance(pl, p_lat, p_lng, p_acc))::int);
  end if;
  -- One open visit at a time; a reading here closes any other open one.
  delete from place_visits where user_id = me and completed_at is null and place_slug <> p_place;
  select * into v from place_visits where user_id = me and place_slug = p_place and completed_at is null order by started_at desc limit 1;
  -- Readings more than 10 minutes apart don't prove you stayed: start over.
  if v.id is null or v.last_seen_at < now() - interval '10 minutes' then
    delete from place_visits where user_id = me and place_slug = p_place and completed_at is null;
    insert into place_visits (user_id, place_slug) values (me, p_place);
    return jsonb_build_object('state', 'started', 'seconds_left', 300);
  end if;
  if v.started_at <= now() - interval '5 minutes' then
    update place_visits set completed_at = now(), last_seen_at = now(), day = today where id = v.id;
    perform award_stamp(me, 'place-' || p_place);
    return jsonb_build_object('state', 'done');
  end if;
  update place_visits set last_seen_at = now() where id = v.id;
  left_s := ceil(extract(epoch from (v.started_at + interval '5 minutes' - now())))::int;
  return jsonb_build_object('state', 'waiting', 'seconds_left', greatest(left_s, 1));
end $$;

/** This month's points: 10 per event check-in, 10 per place visit, 25 per stamp. */
create or replace function month_points(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select ((select count(*) from check_ins c where c.user_id = p_user and c.at >= date_trunc('month', now())) * 10
        + (select count(*) from place_visits v where v.user_id = p_user and v.completed_at >= date_trunc('month', now())) * 10
        + (select count(*) from user_stamps s where s.user_id = p_user and s.earned_at >= date_trunc('month', now())) * 25)::int
$$;
revoke all on function month_points(uuid) from public, anon, authenticated;

-- The Passport: places (visited / all) instead of neighborhoods; every place stamp shows (locked until visited),
-- plus season, holiday and milestone stamps you earned and this season's. Streak counts event check-ins and visits.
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
    'places_total', (select count(*) from places where active),
    'streak_months', (select n from streak),
    'stamps', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'name_ar', s.name_ar, 'kind', s.kind, 'short', s.short,
                 'color', s.color, 'limited', s.limited, 'earned_at', us.earned_at,
                 'visits', case when s.kind = 'place' then (select count(*) from visits v where 'place-' || v.place_slug = s.code) end)
               order by us.earned_at is null, s.sort_order)
               from stamps s left join user_stamps us on us.stamp_code = s.code and us.user_id = auth.uid()
               where (s.kind = 'place' and exists (select 1 from places p where 'place-' || p.slug = s.code and p.active))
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

revoke all on function place_distance(places, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function place_ping(text, double precision, double precision, double precision) from public, anon;
grant execute on function place_ping(text, double precision, double precision, double precision) to authenticated;
revoke all on function nearby_places(double precision, double precision) from public;
grant execute on function nearby_places(double precision, double precision) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The Circle tab, trimmed to what it shows now (people, requests, plans). A plan whose voting time has passed
-- shows its winner right away (most votes, ties to the earliest event), even before anyone opens it to lock it.
-- ---------------------------------------------------------------------------
create or replace function circle_home() returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (select x as id from my_friend_ids() x),
  mine as (
    select p.*, coalesce(p.locked_option_id, case when p.closes_at <= now() then plan_winner(p.id) end) as winner_id
    from crew_plans p join plan_members m on m.plan_id = p.id and m.user_id = auth.uid()
    where p.hidden_at is null
  ),
  shown as (
    select * from mine p
    where p.winner_id is null
       or exists (select 1 from plan_options o join events e on e.id = o.event_id
                  where o.id = p.winner_id and coalesce(e.ends_at, coalesce(o.starts_at, e.starts_at) + interval '3 hours') > now() - interval '6 hours')
  )
  select jsonb_build_object(
    'size', (select count(*) from f),
    'members', coalesce((select jsonb_agg(person_json(f.id) order by (select username from profiles where id = f.id)) from f), '[]'),
    'incoming', coalesce((select jsonb_agg(person_json(requester) order by created_at desc) from friendships
                          where addressee = auth.uid() and status = 'pending' and not blocked_between(requester, addressee)), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', p.id, 'title', p.title, 'closes_at', p.closes_at, 'locked_option_id', p.winner_id,
                 'owner', person_json(p.owner_id), 'is_owner', p.owner_id = auth.uid(),
                 'members', (select count(*) from plan_members x where x.plan_id = p.id),
                 'my_reply', (select reply from plan_members x where x.plan_id = p.id and x.user_id = auth.uid()),
                 'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'event_id', o.event_id, 'starts_at', o.starts_at,
                              'votes', (select count(*) from plan_votes v where v.option_id = o.id),
                              'mine', exists (select 1 from plan_votes v where v.option_id = o.id and v.user_id = auth.uid())) order by o.starts_at nulls last, o.id)
                            from plan_options o where o.plan_id = p.id), '[]')
               ) order by p.winner_id is not null, p.closes_at) from shown p), '[]')
  )
$$;
