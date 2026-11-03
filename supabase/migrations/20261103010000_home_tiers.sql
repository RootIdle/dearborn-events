-- Home screen placement, set by an admin in the portal (imports never write it):
--   'top'  Top pick: big crowds and buzz. Leads the home feed under the Pick of the day, and stands in for the
--          Pick of the day when none is chosen.
--   null   Normal: placed by saves and likes.
--   'low'  Off the home feed: niche (lectures, meetings). Still in What's hot, Explore, search and the calendar.
alter table events add column home_tier text check (home_tier in ('top', 'low'));

-- p_mode 'feed' (the default, and what older app builds send for both the feed and What's hot): Top picks
-- first, off-feed events left out. 'chart' (What's hot in newer builds): everything, ranked only by saves.
drop function if exists trending_events(timestamptz, timestamptz, int);
create function trending_events(p_from timestamptz, p_to timestamptz, p_limit int default 10, p_mode text default 'feed')
returns setof events language sql stable set search_path = public as $$
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, trending_score(e) as score
    from events e
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.kind = 'event'
      and not e.sold_out
      and e.removed_at is null
      and e.starts_at < p_to
      and (e.starts_at >= p_from or e.ends_at > p_from)
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
      and (p_mode = 'chart' or e.home_tier is distinct from 'low')
    order by lower(e.title), e.starts_at
  ) x
  order by (p_mode = 'feed' and (x.ev).home_tier = 'top') desc, ((x.ev).image_url is not null) desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

-- A starting set, so the home screen leads with the season's big events right away. Change any of them in the portal.
update events set home_tier = 'top'
where duplicate_of is null and removed_at is null and starts_at > now() - interval '60 days'
  and title in ('MI Bright Lights Light Fest at Camp Dearborn', 'Festival of Trees', 'Holiday Nights in Greenfield Village',
                'Dearborn Wanderlights Holiday Kickoff', 'The Nutcracker');
update events set home_tier = 'low'
where duplicate_of is null and removed_at is null and starts_at > now() - interval '60 days'
  and (title ilike '%historical society lecture%' or title ilike 'author talk%' or title ilike '%eye opener%');
