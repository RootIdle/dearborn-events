-- Version 2 Home, Trending and collections (docs/v2-spec/docs/03-screens.md).
-- Security invoker throughout: the events policy (published only) applies to every caller.

-- Saves count toward trending as of a moment, so "rank change" compares now with a day ago without snapshots.
create function trending_score_at(e events, p_at timestamptz) returns numeric
language sql stable security definer set search_path = public as $$
  select
      coalesce((select sum(case when s.status = 'going' then 3 else 2 end) from saved_events s
                where s.event_id = e.id and coalesce(s.created_at, s.updated_at) <= p_at), 0)
    + coalesce((select count(*) from saved_events s
                where s.event_id = e.id and s.updated_at <= p_at and s.updated_at > p_at - interval '7 days'), 0) * 2
    + coalesce((select case c.slug when 'festivals' then 4 when 'entertainment' then 3.5 when 'family' then 3
                                   when 'arts-culture' then 2.5 when 'sports-rec' then 1.5 when 'library' then 1 else 0 end
                from categories c where c.id = e.category_id), 0)
    + case when e.image_url is not null then 2 else 0 end;
$$;

/**
 * Trending for a range (Today, This weekend, This month): one row per event, ranked by saves and RSVPs now,
 * with its rank a day earlier (null = new on the list). City business and sold-out events are left out.
 */
create function trending_ranked(p_from timestamptz, p_to timestamptz, p_limit int default 20)
returns table (event_id uuid, rank int, prev_rank int, score numeric)
language sql stable set search_path = public as $$
  with pool as (
    select distinct on (lower(e.title)) e.id, e.title, e.starts_at, e.image_url,
           trending_score_at(e, now()) as now_score,
           trending_score_at(e, now() - interval '1 day') as was_score,
           e.created_at
    from events e
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled' and e.duplicate_of is null and not e.hidden and e.kind = 'event'
      and not e.sold_out and e.removed_at is null and e.date_status = 'confirmed'
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
      and (
        (e.starts_at < p_to and (e.starts_at >= p_from or e.ends_at > p_from))
        or exists (select 1 from jsonb_array_elements(coalesce(e.sessions, '[]')) s
                   where (s ->> 'starts_at')::timestamptz < p_to
                     and coalesce((s ->> 'ends_at')::timestamptz, (s ->> 'starts_at')::timestamptz) > p_from)
      )
    order by lower(e.title), e.starts_at
  ),
  now_rank as (
    select id, now_score, row_number() over (order by now_score desc, (image_url is not null) desc, starts_at, id)::int as rank from pool
  ),
  was_rank as (
    select id, row_number() over (order by was_score desc, (image_url is not null) desc, starts_at, id)::int as rank
    from pool where created_at <= now() - interval '1 day'
  )
  select n.id, n.rank, case when w.rank <= p_limit then w.rank end, n.now_score
  from now_rank n left join was_rank w on w.id = n.id
  where n.rank <= least(p_limit, 50)
  order by n.rank;
$$;
grant execute on function trending_ranked(timestamptz, timestamptz, int) to anon, authenticated;

/**
 * What a collection holds: events tagged with it (events.collections, set by imports and the portal), the 1.0
 * season list (events.season), and events whose title names the holiday. Upcoming and Date TBA alike.
 */
create function collection_event_ids(p_key text, p_limit int default 60)
returns table (event_id uuid)
language sql stable set search_path = public as $$
  with words(key, re) as (values
    ('christmas', '\m(christmas|santa|nutcracker|festival of trees|tree lighting|jingle|sleigh|carols?|gingerbread|winter wonderland|wanderlights|bright lights)\M'),
    ('thanksgiving', '\m(thanksgiving|turkey trot|gobble|harvest|friendsgiving)\M'),
    ('halloween', '\m(hallowe.?en|trunk.or.treat|pumpkins?|haunted|spooky)\M'),
    ('nye', '\m(new year.?s|noon year)\M'),
    ('ramadan', '\m(ramadan|iftar|suhoor)\M'),
    ('eid', '\m(eid)\M'),
    ('july4', '\m(fourth of july|4th of july|independence day|fireworks)\M'),
    ('heritage', '\m(arab american heritage|heritage month)\M')
  )
  select e.id from events e
  where e.duplicate_of is null and not e.hidden and e.removed_at is null and e.status = 'scheduled' and e.kind = 'event'
    and (e.date_status = 'tba' or coalesce(e.ends_at, e.starts_at) > now()
         or exists (select 1 from jsonb_array_elements(coalesce(e.sessions, '[]')) s
                    where coalesce((s ->> 'ends_at')::timestamptz, (s ->> 'starts_at')::timestamptz) > now()))
    and (
      p_key = any (e.collections)
      or e.season = p_key
      or (coalesce(e.season, '') <> 'none' and e.title ~* (select re from words where key = p_key))
    )
  order by (e.date_status = 'tba'), e.starts_at nulls last
  limit least(p_limit, 200);
$$;
grant execute on function collection_event_ids(text, int) to anon, authenticated;
