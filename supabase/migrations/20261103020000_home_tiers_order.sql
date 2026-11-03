

-- Fix: events with no tier compared as null, and nulls sort first under "desc", so Top picks landed last.
create or replace function trending_events(p_from timestamptz, p_to timestamptz, p_limit int default 10, p_mode text default 'feed')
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
  order by (p_mode = 'feed' and coalesce((x.ev).home_tier = 'top', false)) desc, ((x.ev).image_url is not null) desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

