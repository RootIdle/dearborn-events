-- Collections, take two. A season's collection ("Fall picks before the first snow") now holds the season's own
-- themes plus every holiday that starts before the season ends (fall: Thanksgiving, Small Business Saturday and
-- the lead-up to Christmas), up to the season's last day. Wider theme words, matched on title and the opening
-- of the description. Events only (closures and holidays themselves stay off).

create or replace function collection_event_ids(p_key text, p_limit int default 60)
returns table (event_id uuid)
language sql stable set search_path = public as $$
  with words(key, re) as (values
    ('christmas', '\m(christmas|xmas|santa|nutcracker|festival of trees|tree lighting|jingle|sleigh|carols?|caroling|gingerbread|winter wonderland|wanderlights|bright lights|light fest|holidays?|merry|noel|handel|tree market|greens|mummers|yuletide|season.s journeys|sounds of the season)\M'),
    ('thanksgiving', '\m(thanksgiving|turkey|gobble|harvest|friendsgiving|gratitude|grateful|shop small|small business saturday|black friday|pumpkin pie)\M'),
    ('halloween', '\m(hallowe.?en|trunk.or.treat|pumpkins?|haunted|spooky|costume|boo)\M'),
    ('nye', '\m(new year.?s|noon year|countdown)\M'),
    ('ramadan', '\m(ramadan|iftar|suhoor|suhur)\M'),
    ('eid', '\m(eid)\M'),
    ('july4', '\m(fourth of july|4th of july|independence day|fireworks)\M'),
    ('heritage', '\m(arab american heritage|heritage month)\M'),
    ('fall', '\m(fall|autumn|harvest|cider|pumpkins?|hayride|corn maze|apple|orchard)\M'),
    ('winter', '\m(winter|skat(e|ing)|snow|sledding|ice rink)\M'),
    ('spring', '\m(spring|easter|egg hunt|earth day|garden|bloom|blossom)\M'),
    ('summer', '\m(summer|splash|pool party|outdoor concert|movies in the park|beach)\M')
  ),
  -- When p_key is a season: its last day (this year's, or next year's once passed).
  season as (
    select s.key,
      case when make_date(extract(year from detroit_today())::int, split_part(s.end_md, '-', 1)::int, split_part(s.end_md, '-', 2)::int) >= detroit_today()
           then make_date(extract(year from detroit_today())::int, split_part(s.end_md, '-', 1)::int, split_part(s.end_md, '-', 2)::int)
           else make_date(extract(year from detroit_today())::int + 1, split_part(s.end_md, '-', 1)::int, split_part(s.end_md, '-', 2)::int) end as ends
    from seasons s where s.key = p_key
  ),
  -- The theme keys this collection covers: itself, plus holidays inside the season.
  keys as (
    select p_key as k
    union
    select coalesce(h.theme_key, case when h.key like 'small-business-saturday%' then 'thanksgiving' end)
    from season s join holiday_overlays h on h.enabled and h.start_date <= s.ends and h.end_date >= detroit_today()
    union
    select h.key from season s join holiday_overlays h on h.enabled and h.start_date <= s.ends and h.end_date >= detroit_today()
  ),
  res as (select w.re from words w join keys on keys.k = w.key)
  select e.id from events e
  where e.duplicate_of is null and not e.hidden and e.removed_at is null and e.status = 'scheduled' and e.kind = 'event'
    and (e.date_status = 'tba' or coalesce(e.ends_at, e.starts_at) > now()
         or exists (select 1 from jsonb_array_elements(coalesce(e.sessions, '[]')) s
                    where coalesce((s ->> 'ends_at')::timestamptz, (s ->> 'starts_at')::timestamptz) > now()))
    -- A season's list stops at the season's end; Date TBA events count when they usually fall in it.
    and (not exists (select 1 from season)
         or (e.date_status = 'tba' and e.typical_season = p_key)
         or (e.date_status = 'confirmed' and (e.starts_at at time zone 'America/Detroit')::date <= (select ends from season)))
    and (
      e.collections && array(select k from keys where k is not null)
      or e.season in (select k from keys)
      or (e.date_status = 'tba' and e.typical_season = p_key)
      or (coalesce(e.season, '') <> 'none' and exists (
            select 1 from res where e.title ~* res.re or left(coalesce(e.description, ''), 160) ~* res.re))
    )
  order by (e.date_status = 'tba'), e.starts_at nulls last
  limit least(p_limit, 200);
$$;
