-- Roll call for crew plans (replaces ride sharing in the app) and a public Passport leaderboard.
--
-- Roll call: on plan day each member taps where they're at (Getting ready, On my way, Here, Running late). No
-- location is shared, only the status. When everyone who joined is Here (2 or more), the whole crew earns the
-- Crew Night stamp, the one stamp you can only get together.
--
-- Leaderboard: this month's top 10 across Dearborn (check-ins and stamps), plus your own rank. Anyone can opt out
-- in Settings; accounts under 18 are never shown.

create table plan_status (
  plan_id uuid not null references crew_plans on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  status text not null check (status in ('ready', 'on_way', 'here', 'late')),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
alter table plan_status enable row level security;

insert into stamps (code, name, name_ar, kind, neighborhood, short, color, limited, sort_order)
values ('crew-night', 'Crew Night', 'ليلة مع الأصدقاء', 'milestone', null, '★', '#FF7AB6', false, 30)
on conflict (code) do nothing;

create function set_plan_status(p_plan uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  joined int;
  here int;
  m uuid;
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if p_status not in ('ready', 'on_way', 'here', 'late') then raise exception 'unknown status'; end if;
  update plan_members set joined_at = coalesce(joined_at, now()) where plan_id = p_plan and user_id = auth.uid();
  insert into plan_status (plan_id, user_id, status) values (p_plan, auth.uid(), p_status)
  on conflict (plan_id, user_id) do update set status = excluded.status, updated_at = now();
  select count(*) into joined from plan_members where plan_id = p_plan and joined_at is not null;
  select count(*) into here from plan_status s join plan_members pm on pm.plan_id = s.plan_id and pm.user_id = s.user_id
  where s.plan_id = p_plan and s.status = 'here' and pm.joined_at is not null;
  -- Everyone made it: the crew stamp, for each of them.
  if joined >= 2 and here = joined then
    for m in select user_id from plan_members where plan_id = p_plan and joined_at is not null loop
      perform award_stamp(m, 'crew-night');
    end loop;
    return true;
  end if;
  return false;
end $$;
revoke all on function set_plan_status(uuid, text) from public, anon;
grant execute on function set_plan_status(uuid, text) to authenticated;

-- The plan, now with each member's roll-call status.
create or replace function plan_detail(p_plan uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl crew_plans;
begin
  if not is_plan_member(p_plan) then return null; end if;
  select * into pl from crew_plans where id = p_plan;
  if pl.locked_option_id is null and pl.closes_at <= now() then
    perform lock_plan_now(p_plan);
    select * into pl from crew_plans where id = p_plan;
  end if;
  return jsonb_build_object(
    'id', pl.id, 'title', pl.title, 'closes_at', pl.closes_at, 'locked_option_id', pl.locked_option_id, 'locked_at', pl.locked_at,
    'meetup_text', pl.meetup_text, 'owner', person_json(pl.owner_id), 'is_owner', pl.owner_id = auth.uid(),
    'teen', is_teen(auth.uid()),
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'event_id', o.event_id, 'starts_at', o.starts_at,
                 'votes', (select count(*) from plan_votes v where v.option_id = o.id),
                 'mine', exists (select 1 from plan_votes v where v.option_id = o.id and v.user_id = auth.uid()))
               order by coalesce(o.starts_at, (select starts_at from events where id = o.event_id)))
               from plan_options o where o.plan_id = p_plan), '[]'),
    'members', coalesce((select jsonb_agg(person_json(m.user_id) || jsonb_build_object('joined', m.joined_at is not null,
                 'status', (select s.status from plan_status s where s.plan_id = p_plan and s.user_id = m.user_id),
                 'status_at', (select s.updated_at from plan_status s where s.plan_id = p_plan and s.user_id = m.user_id),
                 'me', m.user_id = auth.uid())
               order by m.joined_at nulls last)
               from plan_members m where m.plan_id = p_plan and not blocked_between(auth.uid(), m.user_id)), '[]'),
    'rides', '[]'::jsonb
  );
end $$;

-- Leaderboard opt-out, saved with the other preferences.
alter table profiles add column leaderboard_opt_out boolean not null default false;

create or replace function set_my_preferences(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  interests_ok text[] := array['family', 'arts', 'sports', 'food', 'community', 'faithCulture', 'nightlife', 'outdoors'];
  hoods_ok text[] := array['east-dearborn', 'west-dearborn', 'downtown', 'fairlane', 'southend', 'camp-dearborn'];
begin
  if v_uid is null then raise exception 'Please sign in again.'; end if;
  if p ? 'birth_year' and (p ->> 'birth_year')::int > extract(year from now())::int - 13 then
    raise exception 'You must be 13 or older.';
  end if;
  update profiles set
    locale = case when p ->> 'locale' in ('en', 'ar') then p ->> 'locale' else locale end,
    theme_pref = case when p ->> 'theme_pref' in ('light', 'dark', 'system') then p ->> 'theme_pref' else theme_pref end,
    interests = case when p ? 'interests' then array(
      select distinct x from jsonb_array_elements_text(p -> 'interests') x where x = any (interests_ok)) else interests end,
    home_neighborhoods = case when p ? 'home_neighborhoods' then array(
      select distinct x from jsonb_array_elements_text(p -> 'home_neighborhoods') x where x = any (hoods_ok)) else home_neighborhoods end,
    birth_year = case when p ? 'birth_year' then (p ->> 'birth_year')::int else birth_year end,
    location_consent = coalesce((p ->> 'location_consent')::boolean, location_consent),
    notif_prefs = case when jsonb_typeof(p -> 'notif_prefs') = 'object' then notif_prefs || (p -> 'notif_prefs') else notif_prefs end,
    hide_from_friends_going = coalesce((p ->> 'hide_from_friends_going')::boolean, hide_from_friends_going),
    leaderboard_opt_out = coalesce((p ->> 'leaderboard_opt_out')::boolean, leaderboard_opt_out),
    onboarded_at = case when (p ->> 'onboarded')::boolean then coalesce(onboarded_at, now()) else onboarded_at end
  where id = v_uid;
end $$;

/** This month's points: 10 per check-in, 25 per stamp. */
create function month_points(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select ((select count(*) from check_ins c where c.user_id = p_user and c.at >= date_trunc('month', now())) * 10
        + (select count(*) from user_stamps s where s.user_id = p_user and s.earned_at >= date_trunc('month', now())) * 25)::int
$$;
revoke all on function month_points(uuid) from public, anon, authenticated;

create or replace function my_passport() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select * from check_ins where user_id = auth.uid()),
  months as (select distinct date_trunc('month', at at time zone 'America/Detroit') m from mine),
  streak as (
    select count(*) as n from (
      select m, row_number() over (order by m desc) as k from months
      where m <= date_trunc('month', now() at time zone 'America/Detroit')
    ) x
    where x.m = date_trunc('month', now() at time zone 'America/Detroit') - ((x.k - 1) || ' months')::interval
       or x.m = date_trunc('month', now() at time zone 'America/Detroit') - (x.k || ' months')::interval
  ),
  -- Everyone with points this month who shows on the board: not opted out, not under 18, not blocked with me.
  board as (
    select u.id, month_points(u.id) as pts
    from (select distinct user_id as id from check_ins where at >= date_trunc('month', now())
          union select distinct user_id from user_stamps where earned_at >= date_trunc('month', now())) u
    join profiles p on p.id = u.id
    where not p.leaderboard_opt_out and not is_teen(u.id) and p.username is not null
      and not blocked_between(auth.uid(), u.id)
  ),
  ranked as (select id, pts, rank() over (order by pts desc) as place from board where pts > 0)
  select jsonb_build_object(
    'events', (select count(*) from mine),
    'neighborhoods', (select count(*) from user_stamps us join stamps s on s.code = us.stamp_code where us.user_id = auth.uid() and s.kind = 'neighborhood'),
    'neighborhoods_total', (select count(*) from stamps where kind = 'neighborhood'),
    'streak_months', (select n from streak),
    'stamps', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'name_ar', s.name_ar, 'kind', s.kind, 'short', s.short,
                 'color', s.color, 'limited', s.limited, 'earned_at', us.earned_at,
                 'visits', case when s.kind = 'neighborhood' then (select count(*) from mine c join events e on e.id = c.event_id join venues v on v.id = e.venue_id
                                                                    left join venues pv on pv.id = v.parent_id where coalesce(v.neighborhood, pv.neighborhood) = s.neighborhood) end)
               order by s.sort_order)
               from stamps s left join user_stamps us on us.stamp_code = s.code and us.user_id = auth.uid()
               where s.kind = 'neighborhood' or us.user_id is not null or s.code = (active_theme() ->> 'stamp_code')), '[]'),
    'leaderboard', coalesce((select jsonb_agg(person_json(r.id) || jsonb_build_object('pts', r.pts, 'place', r.place, 'me', r.id = auth.uid(),
                 'friend', are_friends(auth.uid(), r.id)) order by r.place, r.id)
               from (select * from ranked order by place, id limit 10) r), '[]'),
    'my_place', (select place from ranked where id = auth.uid()),
    'my_pts', month_points(auth.uid()),
    'opted_out', (select leaderboard_opt_out from profiles where id = auth.uid())
  )
$$;
