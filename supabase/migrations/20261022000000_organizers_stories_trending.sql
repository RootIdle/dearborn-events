-- Organizers, event "stories" (why go + fun fact), venue feeds, duplicate merging, and trending.

-- ---------------------------------------------------------------------------
-- Venue websites running The Events Calendar (WordPress) publish a JSON feed.
-- ---------------------------------------------------------------------------

alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'rss', 'html', 'manual', 'tribe'));
-- Location for feeds that don't send one per event (e.g. a theater's own calendar).
alter table sources add column default_location text;

insert into sources (slug, name, kind, url, default_location) values
  ('ford-center-theater', 'Michael A. Guido Theater', 'tribe',
   'https://www.dearborntheater.com/wp-json/tribe/events/v1/events',
   'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126'),
  ('dearborn-chamber', 'Dearborn Area Chamber of Commerce', 'tribe',
   'https://www.dearbornareachamber.org/wp-json/tribe/events/v1/events', null)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Organizers: who runs an event, and where to follow them.
-- Rows are synced from ingest/src/catalog.ts (the reviewed source of truth).
-- ---------------------------------------------------------------------------

create table organizers (
  id         smallserial primary key,
  slug       text not null unique,
  name       text not null,
  website    text,
  instagram  text,          -- handle without @
  facebook   text,          -- page URL
  events_url text,          -- their own calendar page
  updated_at timestamptz not null default now()
);

alter table organizers enable row level security;
create policy "public read" on organizers for select using (true);

-- ---------------------------------------------------------------------------
-- Event stories and merging
-- ---------------------------------------------------------------------------

alter table events
  add column organizer_id     smallint references organizers (id) on delete set null,
  add column why              text,      -- one punchy line: why go
  add column why_ar           text,
  add column fun_fact         text,
  add column fun_fact_ar      text,
  add column image_origin_url text,      -- where a copied image came from (skip re-downloading)
  -- Same event listed by a richer source (e.g. the theater's own calendar): hidden from lists.
  add column duplicate_of     uuid references events (id) on delete set null;

create index events_duplicate_of_idx on events (duplicate_of) where duplicate_of is not null;

-- ---------------------------------------------------------------------------
-- Trending: the Top 10, ranked by what Dearborn saves, with a nudge toward
-- the kind of events people go out for (so it isn't empty before anyone saves).
-- ---------------------------------------------------------------------------

create or replace function trending_score(e events)
returns numeric language sql stable security definer set search_path = public as $$
  select
      coalesce((select sum(case when s.status = 'going' then 3 else 2 end) from saved_events s where s.event_id = e.id), 0)
    -- recent saves count again, so new buzz rises
    + coalesce((select count(*) from saved_events s where s.event_id = e.id and s.updated_at > now() - interval '7 days'), 0) * 2
    + coalesce((select case c.slug when 'festivals' then 4 when 'entertainment' then 3.5 when 'family' then 3
                                   when 'arts-culture' then 2.5 when 'sports-rec' then 1.5 when 'library' then 1 else 0 end
                from categories c where c.id = e.category_id), 0)
    + case when e.image_url is not null then 2 else 0 end
    + case when e.fun_fact is not null then 0.5 else 0 end;
$$;

grant execute on function trending_score(events) to anon, authenticated;

-- Excludes routine city business and repeats of the same show (one row per title).
create or replace function trending_events(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns setof events language sql stable set search_path = public as $$
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, trending_score(e) as score
    from events e
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and e.starts_at < p_to
      and (e.starts_at >= p_from or e.ends_at > p_from)
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
    order by lower(e.title), e.starts_at
  ) x
  order by x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

-- "Picked for you": upcoming events in the categories the signed-in user saves most.
create or replace function events_for_you(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns setof events language sql stable set search_path = public as $$
  with likes as (
    select e.category_id, count(*) as n
    from saved_events s join events e on e.id = s.event_id
    where s.user_id = auth.uid() and e.category_id is not null
    group by e.category_id
  )
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, l.n, trending_score(e) as score
    from events e
    join likes l on l.category_id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and e.starts_at >= p_from and e.starts_at < p_to
      and not exists (select 1 from saved_events s where s.event_id = e.id and s.user_id = auth.uid())
    order by lower(e.title), e.starts_at
  ) x
  order by x.n desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

grant execute on function trending_events(timestamptz, timestamptz, int), events_for_you(timestamptz, timestamptz, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Instagram accounts to watch: the ones each organizer links from its own website.
-- (dearborn.gov links @dearborngov, not the @dearborn seeded earlier.)
-- ---------------------------------------------------------------------------

insert into instagram_accounts (username, display_name, default_venue) values
  ('dearborngov', 'City of Dearborn', null),
  ('dearbornparks', 'Dearborn Parks & Recreation', 'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126'),
  ('dearbornsymphony', 'Dearborn Symphony', 'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126'),
  ('dearbornlibrary', 'Dearborn Public Library', 'Henry Ford Centennial Library, 16301 Michigan Ave, Dearborn, MI 48126'),
  ('dearbornhistoricalmuseum', 'Dearborn Historical Museum', 'Commandant''s Quarters, 21950 Michigan Ave, Dearborn, MI 48124'),
  ('fotmichigan', 'Festival of Trees', 'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126'),
  ('mibrightlights', 'MI Bright Lights', 'Camp Dearborn, 1700 General Motors Rd, Milford, MI 48380')
on conflict (username) do nothing;
