-- Cancelled events stay in the app, marked "Cancelled by the organizer", instead of disappearing.
-- Events a source stops listing used to be deleted on the next import. Organizers often remove a cancelled
-- event instead of marking it, so now the import sets removed_at and keeps the row: it leaves the app until
-- an admin checks it (Review queue → "No longer listed"): mark it cancelled (it shows again, marked) or delete it.
-- If the source lists it again, the import clears removed_at.
alter table events add column removed_at timestamptz;
create index events_removed on events (removed_at) where removed_at is not null;

-- What's hot and For you also skip events waiting for that check.
create or replace function trending_events(p_from timestamptz, p_to timestamptz, p_limit int default 10)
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
    order by lower(e.title), e.starts_at
  ) x
  order by ((x.ev).image_url is not null) desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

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
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.kind = 'event'
      and not e.sold_out
      and e.removed_at is null
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
      and e.starts_at >= p_from and e.starts_at < p_to
      and not exists (select 1 from saved_events s where s.event_id = e.id and s.user_id = auth.uid())
    order by lower(e.title), e.starts_at
  ) x
  order by ((x.ev).image_url is not null) desc, x.n desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;
