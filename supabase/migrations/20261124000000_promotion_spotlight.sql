-- Spotlight (2026-11-24): paid placement moves into a swipeable carousel above Trending, with 5 positions priced
-- by position (the 1st card is seen most). Trending #1 to #5 is now always the real ranking. Featured and Boost are
-- no longer sold; promotions already booked keep running to their end date (the app shows them in the carousel).
-- One event per position at a time. A position runs 1 or 2 weeks from the start date the organizer picks, never
-- past the event.

alter table promotion_packages
  drop constraint promotion_packages_kind_check,
  add constraint promotion_packages_kind_check check (kind in ('featured', 'boost', 'spot')),
  add column position smallint check (position between 1 and 5),
  add constraint promotion_packages_spot_position check ((kind = 'spot') = (position is not null));

alter table promotions
  drop constraint promotions_kind_check,
  add constraint promotions_kind_check check (kind in ('featured', 'boost', 'spot')),
  add column position smallint check (position between 1 and 5),
  add constraint promotions_spot_position check ((kind = 'spot') = (position is not null));

update promotion_packages set active = false where kind in ('featured', 'boost');

-- Per week: $99, $79, $64, $54, $44. Two weeks cost double.
insert into promotion_packages (code, kind, position, label, label_ar, days, price_cents, sort_order) values
  ('spot-1-7',  'spot', 1, 'Spotlight 1st · 1 week',  'الأضواء الأولى · أسبوع',   7,  9900, 11),
  ('spot-1-14', 'spot', 1, 'Spotlight 1st · 2 weeks', 'الأضواء الأولى · أسبوعان', 14, 19800, 12),
  ('spot-2-7',  'spot', 2, 'Spotlight 2nd · 1 week',  'الأضواء الثانية · أسبوع',   7,  7900, 13),
  ('spot-2-14', 'spot', 2, 'Spotlight 2nd · 2 weeks', 'الأضواء الثانية · أسبوعان', 14, 15800, 14),
  ('spot-3-7',  'spot', 3, 'Spotlight 3rd · 1 week',  'الأضواء الثالثة · أسبوع',   7,  6400, 15),
  ('spot-3-14', 'spot', 3, 'Spotlight 3rd · 2 weeks', 'الأضواء الثالثة · أسبوعان', 14, 12800, 16),
  ('spot-4-7',  'spot', 4, 'Spotlight 4th · 1 week',  'الأضواء الرابعة · أسبوع',   7,  5400, 17),
  ('spot-4-14', 'spot', 4, 'Spotlight 4th · 2 weeks', 'الأضواء الرابعة · أسبوعان', 14, 10800, 18),
  ('spot-5-7',  'spot', 5, 'Spotlight 5th · 1 week',  'الأضواء الخامسة · أسبوع',   7,  4400, 19),
  ('spot-5-14', 'spot', 5, 'Spotlight 5th · 2 weeks', 'الأضواء الخامسة · أسبوعان', 14, 8800, 20)
on conflict (code) do nothing;

-- What the app shows today, now with the carousel position (null for Featured and Boost bought before Spotlight).
drop function if exists live_promotions();
create function live_promotions()
returns table (promotion_id uuid, kind text, event_id uuid, "position" smallint)
language sql stable security definer set search_path = public as $$
  select p.id, p.kind, p.event_id, p.position
  from promotions p
  join events e on e.id = p.event_id
  where p.status = 'approved'
    and p.payment_status in ('paid', 'captured', 'comped')
    and (now() at time zone 'America/Detroit')::date between p.starts_on and p.ends_on
    and e.status = 'scheduled' and e.review_status = 'published' and not e.hidden and e.duplicate_of is null and not e.sold_out
    and coalesce(e.ends_at, e.starts_at) > now()
  order by p.position nulls last, p.starts_on, p.created_at;
$$;
revoke all on function live_promotions() from public;
grant execute on function live_promotions() to anon, authenticated;

-- How many promotions of a kind overlap a date range (pending ones hold their spot); for Spotlight, in one position.
drop function if exists promotion_load(text, date, date, uuid);
create function promotion_load(p_kind text, p_from date, p_to date, p_except uuid default null, p_position smallint default null)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from promotions
  where kind = p_kind
    and (p_position is null or position = p_position)
    and status in ('pending', 'approved')
    and starts_on <= p_to and ends_on >= p_from
    and id is distinct from p_except;
$$;
revoke all on function promotion_load(text, date, date, uuid, smallint) from public, anon, authenticated;
grant execute on function promotion_load(text, date, date, uuid, smallint) to service_role;
