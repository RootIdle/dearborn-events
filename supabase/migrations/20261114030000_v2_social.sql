-- Version 2 social layer (docs/v2-spec 02 §11-12): friends, friends going, organizer follows, crew plans with
-- votes and rides, Circle posts and Moments, event walls, reports, check-ins, vibe checks, the Passport, and the
-- in-app Activity list. Everything is read through security-definer functions that apply friendship, blocks,
-- privacy and age rules; tables are closed to direct reads except where a policy says otherwise.
-- Usernames and photos are public; names and emails never leave these functions.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

/** Age from birth_year (null when unknown). Teens 13 to 17 get the restricted defaults. */
create function user_age(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when birth_year is null then null else extract(year from now())::int - birth_year end
  from profiles where id = p_user
$$;

create function is_teen(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(user_age(p_user) < 18, false)
$$;

/** Either one blocked the other. */
create function blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;

/** Public face of a person: username and photo only. */
create function person_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'name', coalesce('@' || username, ''), 'username', username, 'avatar_url', avatar_url)
  from profiles where id = p_user
$$;

-- ---------------------------------------------------------------------------
-- Friends: a request, then a two-way friendship. Blocking ends it and hides both from each other everywhere.
-- ---------------------------------------------------------------------------
create table friendships (
  requester uuid not null references auth.users on delete cascade,
  addressee uuid not null references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index friendships_addressee on friendships (addressee, status);
alter table friendships enable row level security;
create policy "own rows" on friendships for select to authenticated using (auth.uid() in (requester, addressee));

create table user_mutes (
  muter uuid not null references auth.users on delete cascade,
  muted uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (muter, muted)
);
alter table user_mutes enable row level security;
create policy "own rows" on user_mutes for select to authenticated using (muter = auth.uid());

/** My friends (accepted, not blocked). */
create function my_friend_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select case when f.requester = auth.uid() then f.addressee else f.requester end
  from friendships f
  where f.status = 'accepted' and auth.uid() in (f.requester, f.addressee)
    and not blocked_between(f.requester, f.addressee)
$$;

create function are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships f
    where f.status = 'accepted' and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  ) and not blocked_between(a, b)
$$;

/** People by username, with how they relate to me. Blocked people never appear. */
create function search_people(p_q text, p_limit int default 20)
returns table (id uuid, username text, avatar_url text, relation text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar_url,
    case
      when are_friends(auth.uid(), p.id) then 'friend'
      when exists (select 1 from friendships f where f.requester = auth.uid() and f.addressee = p.id and f.status = 'pending') then 'requested'
      when exists (select 1 from friendships f where f.requester = p.id and f.addressee = auth.uid() and f.status = 'pending') then 'incoming'
      else 'none'
    end
  from profiles p
  where auth.uid() is not null and p.id <> auth.uid() and p.username is not null
    and length(trim(coalesce(p_q, ''))) >= 2
    and p.username like lower(regexp_replace(trim(p_q), '^@', '')) || '%'
    and not blocked_between(auth.uid(), p.id)
  order by p.username
  limit least(p_limit, 50)
$$;

create function send_friend_request(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if p_user = me or blocked_between(me, p_user) then raise exception 'not allowed'; end if;
  if not exists (select 1 from profiles where id = p_user and username is not null) then raise exception 'not found'; end if;
  -- Teens only get requests from adults they already know: an adult can't start one with a teen.
  if is_teen(p_user) and not is_teen(me) then raise exception 'This account can’t receive friend requests from you.'; end if;
  -- They already asked me: that's a yes.
  if exists (select 1 from friendships where requester = p_user and addressee = me and status = 'pending') then
    update friendships set status = 'accepted', responded_at = now() where requester = p_user and addressee = me;
    perform add_activity(p_user, 'friend_accepted', 'social', jsonb_build_object('person', person_json(me)), '/circle');
    return 'friend';
  end if;
  insert into friendships (requester, addressee) values (me, p_user) on conflict do nothing;
  perform add_activity(p_user, 'friend_request', 'social', jsonb_build_object('person', person_json(me)), '/circle?tab=requests');
  return 'requested';
end $$;

create function respond_friend_request(p_user uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if p_accept then
    update friendships set status = 'accepted', responded_at = now() where requester = p_user and addressee = me and status = 'pending';
    if found then perform add_activity(p_user, 'friend_accepted', 'social', jsonb_build_object('person', person_json(me)), '/circle'); end if;
  else
    delete from friendships where requester = p_user and addressee = me and status = 'pending';
  end if;
end $$;

create function remove_friend(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from friendships where (requester = auth.uid() and addressee = p_user) or (requester = p_user and addressee = auth.uid())
$$;

/** Block: ends any friendship and request, and hides both people from each other. */
create function block_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_user = auth.uid() then raise exception 'not allowed'; end if;
  insert into user_blocks (blocker, blocked) values (auth.uid(), p_user) on conflict do nothing;
  perform remove_friend(p_user);
end $$;

create function unblock_user(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from user_blocks where blocker = auth.uid() and blocked = p_user
$$;

create function set_mute(p_user uuid, p_on boolean) returns void
language sql security definer set search_path = public as $$
  insert into user_mutes (muter, muted) select auth.uid(), p_user where p_on and auth.uid() is not null on conflict do nothing;
  delete from user_mutes where not p_on and muter = auth.uid() and muted = p_user;
$$;

/** My friends and pending requests, for the Circle's friends list. */
create function my_people() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(person_json(f) order by (select username from profiles where id = f)) from my_friend_ids() f), '[]'),
    'incoming', coalesce((select jsonb_agg(person_json(requester) order by created_at desc) from friendships
                          where addressee = auth.uid() and status = 'pending' and not blocked_between(requester, addressee)), '[]'),
    'outgoing', coalesce((select jsonb_agg(person_json(addressee) order by created_at desc) from friendships
                          where requester = auth.uid() and status = 'pending'), '[]'),
    'blocked', coalesce((select jsonb_agg(person_json(blocked)) from user_blocks where blocker = auth.uid()), '[]')
  )
$$;

-- ---------------------------------------------------------------------------
-- Friends going: friends with a Going RSVP that they let friends see. Never private RSVPs, never people who
-- hide themselves from "friends going".
-- ---------------------------------------------------------------------------
create function friends_going(p_event_ids uuid[]) returns table (event_id uuid, friend_count int, people jsonb)
language sql stable security definer set search_path = public as $$
  with mine as (select f as id from my_friend_ids() f),
  going as (
    select s.event_id, s.user_id, s.updated_at
    from saved_events s join mine m on m.id = s.user_id join profiles p on p.id = s.user_id
    where s.event_id = any (p_event_ids) and s.status = 'going' and s.visibility = 'friends' and not p.hide_from_friends_going
  )
  select g.event_id, count(*)::int,
         (select jsonb_agg(person_json(x.user_id)) from (select user_id from going g2 where g2.event_id = g.event_id order by g2.updated_at desc limit 3) x)
  from going g group by g.event_id
$$;

-- ---------------------------------------------------------------------------
-- Organizer follows
-- ---------------------------------------------------------------------------
create table organizer_follows (
  user_id uuid not null references auth.users on delete cascade,
  organizer_id smallint not null references organizers on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, organizer_id)
);
alter table organizer_follows enable row level security;
create policy "own rows" on organizer_follows for select to authenticated using (user_id = auth.uid());

create function toggle_follow(p_organizer smallint) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  delete from organizer_follows where user_id = auth.uid() and organizer_id = p_organizer;
  if found then return false; end if;
  insert into organizer_follows (user_id, organizer_id) values (auth.uid(), p_organizer);
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Activity: every notification lands here (pushed or not). Pushes are sent by ingest/src/notify.ts, which applies
-- caps and quiet hours and marks `pushed`.
-- ---------------------------------------------------------------------------
create table activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  type text not null,
  cap_group text not null check (cap_group in ('social', 'utility', 'promo', 'exempt')),
  -- What the message is about (person, event, plan ...), rendered in the recipient's language by the app and notify.ts.
  payload jsonb not null default '{}',
  -- The exact screen it opens: /events/{id}, /plans/{id}, /posts/{id}, /circle ...
  link text not null check (link ~ '^/'),
  -- Several friends going to one event become one row (bundle_key), never one per friend.
  bundle_key text,
  pushed boolean not null default false,
  push_decided_at timestamptz,
  read_at timestamptz,
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index activity_user on activity (user_id, created_at desc);
create index activity_unsent on activity (created_at) where push_decided_at is null;
create unique index activity_bundle on activity (user_id, bundle_key) where bundle_key is not null;
alter table activity enable row level security;
create policy "own rows" on activity for select to authenticated using (user_id = auth.uid());

create function add_activity(p_user uuid, p_type text, p_cap text, p_payload jsonb, p_link text, p_bundle text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  if p_bundle is null then
    insert into activity (user_id, type, cap_group, payload, link) values (p_user, p_type, p_cap, p_payload, p_link);
  else
    -- Bundle: grow the existing row (still unsent) instead of adding one.
    insert into activity (user_id, type, cap_group, payload, link, bundle_key) values (p_user, p_type, p_cap, p_payload, p_link, p_bundle)
    on conflict (user_id, bundle_key) where bundle_key is not null do update
      set payload = excluded.payload, created_at = now(), read_at = null,
          push_decided_at = case when activity.pushed then activity.push_decided_at else null end;
  end if;
end $$;
revoke all on function add_activity(uuid, text, text, jsonb, text, text) from public, anon, authenticated;

create function my_activity(p_limit int default 50) returns setof activity
language sql stable security definer set search_path = public as $$
  select * from activity where user_id = auth.uid() order by created_at desc limit least(p_limit, 100)
$$;

create function mark_activity_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = public as $$
  update activity set read_at = now() where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids))
$$;

-- Friends going (bundled): when I RSVP Going (visible to friends), each friend gets one row per event that
-- names the newest friend and counts the rest, once 2 or more of their friends are going within 24 hours.
create function notify_friends_going() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f uuid;
  n int;
  newest jsonb;
  ev record;
begin
  if new.status <> 'going' or new.visibility <> 'friends' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'going' and old.visibility = 'friends' then return new; end if;
  if exists (select 1 from profiles where id = new.user_id and hide_from_friends_going) then return new; end if;
  select id, title, title_ar into ev from events where id = new.event_id;
  for f in
    select case when fr.requester = new.user_id then fr.addressee else fr.requester end
    from friendships fr where fr.status = 'accepted' and new.user_id in (fr.requester, fr.addressee)
  loop
    continue when blocked_between(f, new.user_id);
    select count(*) into n from saved_events s
    join friendships fr on fr.status = 'accepted' and ((fr.requester = f and fr.addressee = s.user_id) or (fr.addressee = f and fr.requester = s.user_id))
    join profiles p on p.id = s.user_id
    where s.event_id = new.event_id and s.status = 'going' and s.visibility = 'friends' and not p.hide_from_friends_going
      and s.updated_at > now() - interval '24 hours';
    continue when n < 2;
    -- They're going too: no need to tell them.
    continue when exists (select 1 from saved_events where user_id = f and event_id = new.event_id and status = 'going');
    newest := person_json(new.user_id);
    perform add_activity(f, 'friends_going', 'social',
      jsonb_build_object('person', newest, 'count', n - 1, 'event', jsonb_build_object('id', ev.id, 'title', ev.title, 'title_ar', ev.title_ar)),
      '/events/' || new.event_id, 'friends_going:' || new.event_id);
  end loop;
  return new;
end $$;
create trigger saved_events_friends_going after insert or update on saved_events for each row execute function notify_friends_going();

-- ---------------------------------------------------------------------------
-- Crew plans: 2 or 3 events, friends vote until closes_at, the winner locks (ties: earliest event), then a
-- meetup point and ride seats. Teens can't offer or take rides.
-- ---------------------------------------------------------------------------
create table crew_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  title text not null check (length(trim(title)) between 1 and 80),
  closes_at timestamptz not null,
  locked_option_id uuid,
  locked_at timestamptz,
  meetup_text text check (length(meetup_text) <= 200),
  created_at timestamptz not null default now()
);
create table plan_options (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references crew_plans on delete cascade,
  event_id uuid not null references events on delete cascade,
  starts_at timestamptz,
  unique (plan_id, event_id, starts_at)
);
alter table crew_plans add constraint crew_plans_locked_fk foreign key (locked_option_id) references plan_options (id) on delete set null;
create table plan_members (
  plan_id uuid not null references crew_plans on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz,
  invited_by uuid references auth.users on delete set null,
  primary key (plan_id, user_id)
);
create table plan_votes (
  plan_id uuid not null references crew_plans on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  option_id uuid not null references plan_options on delete cascade,
  voted_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
create table ride_offers (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references crew_plans on delete cascade,
  driver_id uuid not null references auth.users on delete cascade,
  seats smallint not null check (seats between 1 and 8),
  note text check (length(note) <= 120),
  created_at timestamptz not null default now(),
  unique (plan_id, driver_id)
);
create table ride_seats (
  ride_id uuid not null references ride_offers on delete cascade,
  rider_id uuid not null references auth.users on delete cascade,
  primary key (ride_id, rider_id)
);
alter table crew_plans enable row level security;
alter table plan_options enable row level security;
alter table plan_members enable row level security;
alter table plan_votes enable row level security;
alter table ride_offers enable row level security;
alter table ride_seats enable row level security;

create function is_plan_member(p_plan uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plan_members where plan_id = p_plan and user_id = auth.uid())
$$;

/** The winning option: most votes, ties to the earliest event. */
create function plan_winner(p_plan uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select o.id from plan_options o
  left join events e on e.id = o.event_id
  where o.plan_id = p_plan
  order by (select count(*) from plan_votes v where v.option_id = o.id) desc, coalesce(o.starts_at, e.starts_at) nulls last, o.id
  limit 1
$$;

create function lock_plan_now(p_plan uuid, p_option uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  win uuid;
  m uuid;
  pl crew_plans;
begin
  select * into pl from crew_plans where id = p_plan;
  if pl.locked_option_id is not null then return; end if;
  win := coalesce(p_option, plan_winner(p_plan));
  update crew_plans set locked_option_id = win, locked_at = now() where id = p_plan;
  for m in select user_id from plan_members where plan_id = p_plan and joined_at is not null loop
    perform add_activity(m, 'plan_locked', 'social', jsonb_build_object('plan', jsonb_build_object('id', p_plan, 'title', pl.title)), '/plans/' || p_plan);
  end loop;
end $$;

create function create_plan(p_title text, p_closes_at timestamptz, p_options jsonb, p_invite uuid[] default '{}') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pid uuid;
  o jsonb;
  f uuid;
  n int := jsonb_array_length(coalesce(p_options, '[]'));
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if n < 1 or n > 3 then raise exception 'Pick 1 to 3 events.'; end if;
  if p_closes_at < now() + interval '15 minutes' or p_closes_at > now() + interval '30 days' then raise exception 'Voting must close between 15 minutes and 30 days from now.'; end if;
  if (select count(*) from crew_plans where owner_id = me and created_at > now() - interval '1 day') >= 20 then raise exception 'Too many plans today. Try again tomorrow.'; end if;
  insert into crew_plans (owner_id, title, closes_at) values (me, trim(p_title), p_closes_at) returning id into pid;
  insert into plan_members (plan_id, user_id, joined_at) values (pid, me, now());
  for o in select value from jsonb_array_elements(p_options) loop
    if not exists (select 1 from events where id = (o ->> 'event_id')::uuid and review_status = 'published') then raise exception 'event not found'; end if;
    insert into plan_options (plan_id, event_id, starts_at) values (pid, (o ->> 'event_id')::uuid, nullif(o ->> 'starts_at', '')::timestamptz)
    on conflict do nothing;
  end loop;
  foreach f in array coalesce(p_invite, '{}') loop
    continue when not are_friends(me, f);
    insert into plan_members (plan_id, user_id, invited_by) values (pid, f, me) on conflict do nothing;
    perform add_activity(f, 'plan_invite', 'social', jsonb_build_object('person', person_json(me), 'plan', jsonb_build_object('id', pid, 'title', trim(p_title))), '/plans/' || pid);
  end loop;
  return pid;
end $$;

create function invite_to_plan(p_plan uuid, p_users uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid; pl crew_plans;
begin
  select * into pl from crew_plans where id = p_plan;
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  foreach f in array p_users loop
    continue when not are_friends(auth.uid(), f);
    insert into plan_members (plan_id, user_id, invited_by) values (p_plan, f, auth.uid()) on conflict do nothing;
    if found then
      perform add_activity(f, 'plan_invite', 'social', jsonb_build_object('person', person_json(auth.uid()), 'plan', jsonb_build_object('id', p_plan, 'title', pl.title)), '/plans/' || p_plan);
    end if;
  end loop;
end $$;

create function join_plan(p_plan uuid, p_join boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if p_join then
    update plan_members set joined_at = coalesce(joined_at, now()) where plan_id = p_plan and user_id = auth.uid();
  else
    if exists (select 1 from crew_plans where id = p_plan and owner_id = auth.uid()) then
      delete from crew_plans where id = p_plan;
    else
      delete from plan_members where plan_id = p_plan and user_id = auth.uid();
      delete from plan_votes where plan_id = p_plan and user_id = auth.uid();
      delete from ride_seats where rider_id = auth.uid() and ride_id in (select id from ride_offers where plan_id = p_plan);
      delete from ride_offers where plan_id = p_plan and driver_id = auth.uid();
    end if;
  end if;
end $$;

create function vote_plan(p_plan uuid, p_option uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pl crew_plans;
begin
  select * into pl from crew_plans where id = p_plan;
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if pl.locked_option_id is not null or pl.closes_at <= now() then raise exception 'Voting is closed.'; end if;
  if not exists (select 1 from plan_options where id = p_option and plan_id = p_plan) then raise exception 'not found'; end if;
  update plan_members set joined_at = coalesce(joined_at, now()) where plan_id = p_plan and user_id = auth.uid();
  insert into plan_votes (plan_id, user_id, option_id) values (p_plan, auth.uid(), p_option)
  on conflict (plan_id, user_id) do update set option_id = excluded.option_id, voted_at = now();
end $$;

/** The owner locks early (optionally choosing the option); anyone can trigger the lock once voting has closed. */
create function lock_plan(p_plan uuid, p_option uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare pl crew_plans;
begin
  select * into pl from crew_plans where id = p_plan;
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if pl.owner_id <> auth.uid() and pl.closes_at > now() then raise exception 'Only the plan’s owner can lock it early.'; end if;
  if p_option is not null and not exists (select 1 from plan_options where id = p_option and plan_id = p_plan) then raise exception 'not found'; end if;
  perform lock_plan_now(p_plan, case when pl.owner_id = auth.uid() then p_option end);
end $$;

create function set_meetup(p_plan uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  update crew_plans set meetup_text = nullif(trim(p_text), '') where id = p_plan;
end $$;

create function offer_ride(p_plan uuid, p_seats int, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if is_teen(auth.uid()) then raise exception 'Ride sharing isn’t available for accounts under 18.'; end if;
  if p_seats < 1 then
    delete from ride_offers where plan_id = p_plan and driver_id = auth.uid();
  else
    insert into ride_offers (plan_id, driver_id, seats, note) values (p_plan, auth.uid(), least(p_seats, 8), nullif(trim(p_note), ''))
    on conflict (plan_id, driver_id) do update set seats = excluded.seats, note = excluded.note;
  end if;
end $$;

create function claim_seat(p_ride uuid, p_take boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r ride_offers;
begin
  select * into r from ride_offers where id = p_ride;
  if r.id is null or not is_plan_member(r.plan_id) then raise exception 'not allowed'; end if;
  if not p_take then
    delete from ride_seats where ride_id = p_ride and rider_id = auth.uid();
    return;
  end if;
  if is_teen(auth.uid()) then raise exception 'Ride sharing isn’t available for accounts under 18.'; end if;
  if r.driver_id = auth.uid() then raise exception 'That’s your own ride.'; end if;
  if (select count(*) from ride_seats where ride_id = p_ride) >= r.seats then raise exception 'This ride is full.'; end if;
  -- One seat per plan.
  delete from ride_seats where rider_id = auth.uid() and ride_id in (select id from ride_offers where plan_id = r.plan_id);
  insert into ride_seats (ride_id, rider_id) values (p_ride, auth.uid());
end $$;

/** A plan for its members: options with vote counts and my vote, members, rides. Locks itself once voting closes. */
create function plan_detail(p_plan uuid) returns jsonb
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
    'members', coalesce((select jsonb_agg(person_json(m.user_id) || jsonb_build_object('joined', m.joined_at is not null) order by m.joined_at nulls last)
               from plan_members m where m.plan_id = p_plan and not blocked_between(auth.uid(), m.user_id)), '[]'),
    'rides', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'driver', person_json(r.driver_id), 'seats', r.seats, 'note', r.note,
                 'riders', coalesce((select jsonb_agg(person_json(s.rider_id)) from ride_seats s where s.ride_id = r.id), '[]'),
                 'mine', r.driver_id = auth.uid(),
                 'taken', exists (select 1 from ride_seats s where s.ride_id = r.id and s.rider_id = auth.uid())) order by r.created_at)
               from ride_offers r where r.plan_id = p_plan), '[]')
  );
end $$;

/** My plans, newest first: open ones with their closing time, locked ones with the winning event. */
create function my_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'title', p.title, 'closes_at', p.closes_at, 'locked', p.locked_option_id is not null,
    'owner', person_json(p.owner_id), 'joined', m.joined_at is not null,
    'event_ids', (select jsonb_agg(o.event_id) from plan_options o where o.plan_id = p.id),
    'winner_event_id', (select o.event_id from plan_options o where o.id = p.locked_option_id),
    'members', (select count(*) from plan_members x where x.plan_id = p.id and x.joined_at is not null)
  ) order by p.created_at desc), '[]')
  from crew_plans p join plan_members m on m.plan_id = p.id and m.user_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Posts: Circle posts, Moments (photos, 24 hours) and event walls (people with an RSVP; the organizer can pin).
-- Auto-hidden at 3 reports until a moderator reviews. Blocked words in English and Arabic are refused.
-- ---------------------------------------------------------------------------
create table post_blocked_terms (term text primary key check (term = lower(term)), note text);
alter table post_blocked_terms enable row level security;
create policy "admin all" on post_blocked_terms for all to authenticated using (is_admin()) with check (is_admin());

create table posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users on delete cascade,
  scope text not null check (scope in ('circle', 'event_wall', 'moment')),
  event_id uuid references events on delete cascade,
  body text check (length(body) <= 1000),
  media_path text check (media_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'),
  pinned boolean not null default false,
  expires_at timestamptz,
  moderation_state text not null default 'visible' check (moderation_state in ('visible', 'auto_hidden', 'removed', 'approved')),
  created_at timestamptz not null default now(),
  check (scope <> 'event_wall' or event_id is not null),
  check (scope <> 'moment' or media_path is not null),
  check (body is not null or media_path is not null)
);
create index posts_event on posts (event_id, created_at desc) where event_id is not null;
create index posts_author on posts (author_id, created_at desc);
alter table posts enable row level security;
create policy "admin all" on posts for all to authenticated using (is_admin()) with check (is_admin());

create table post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts on delete cascade,
  reporter_id uuid not null references auth.users on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text,
  unique (post_id, reporter_id)
);
alter table post_reports enable row level security;
create policy "admin all" on post_reports for all to authenticated using (is_admin()) with check (is_admin());

/** True when the text uses a blocked word (English list shared with usernames, plus post_blocked_terms in any script). */
create function text_problem(p_text text) returns boolean
language sql stable security definer set search_path = public as $$
  with words as (select w from regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]]+') w where w <> '')
  select exists (select 1 from username_terms t, words where (t.match = 'word' and w = t.term) or (t.match = 'anywhere' and position(t.term in w) > 0))
      or exists (select 1 from post_blocked_terms b where position(b.term in lower(coalesce(p_text, ''))) > 0)
$$;

/** Who can read a wall: people with an RSVP to the event, and admins. */
create function can_see_wall(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from saved_events where event_id = p_event and user_id = auth.uid())
$$;

create function create_post(p_scope text, p_body text, p_event uuid default null, p_media text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); pid uuid;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if not exists (select 1 from profiles where id = me and username is not null) then raise exception 'Choose a username first.'; end if;
  if (select count(*) from posts where author_id = me and created_at > now() - interval '1 hour') >= 20 then raise exception 'You’re posting a lot. Try again in a bit.'; end if;
  if text_problem(p_body) then raise exception 'Please keep it friendly. That wording isn’t allowed.'; end if;
  if p_scope = 'event_wall' and not exists (select 1 from saved_events where event_id = p_event and user_id = me) then raise exception 'RSVP to post on the wall.'; end if;
  if p_media is not null and split_part(p_media, '/', 1) <> me::text then raise exception 'invalid photo'; end if;
  insert into posts (author_id, scope, event_id, body, media_path, expires_at)
  values (me, p_scope, p_event, nullif(trim(p_body), ''), p_media, case when p_scope = 'moment' then now() + interval '24 hours' end)
  returning id into pid;
  return pid;
end $$;

create function delete_post(p_post uuid) returns void
language sql security definer set search_path = public as $$
  delete from posts where id = p_post and author_id = auth.uid()
$$;

create function report_post(p_post uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  insert into post_reports (post_id, reporter_id, reason) values (p_post, auth.uid(), p_reason) on conflict do nothing;
  -- 3 reports: hidden until a moderator looks.
  update posts set moderation_state = 'auto_hidden'
  where id = p_post and moderation_state = 'visible'
    and (select count(*) from post_reports r where r.post_id = p_post and r.resolved_at is null) >= 3;
end $$;

/** The organizer (or an admin) pins a wall post. Organizer accounts arrive with the console; admins today. */
create function pin_post(p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() and not exists (
    select 1 from posts p join events e on e.id = p.event_id join org_members m on m.organizer_id = e.organizer_id
    where p.id = p_post and m.user_id = auth.uid()) then raise exception 'not allowed'; end if;
  update posts set pinned = p_on where id = p_post and scope = 'event_wall';
end $$;

create function post_json(p posts) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'scope', p.scope, 'author', person_json(p.author_id), 'is_mine', p.author_id = auth.uid(),
    'body', p.body, 'media_path', p.media_path, 'pinned', p.pinned, 'event_id', p.event_id, 'created_at', p.created_at, 'expires_at', p.expires_at)
$$;

create function event_wall(p_event uuid, p_limit int default 50) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not can_see_wall(p_event) then null else coalesce((
    select jsonb_agg(post_json(x) order by x.pinned desc, x.created_at desc) from (
      select * from posts p
      where p.event_id = p_event and p.scope = 'event_wall' and p.moderation_state in ('visible', 'approved')
        and not blocked_between(auth.uid(), p.author_id)
        and not exists (select 1 from user_mutes m where m.muter = auth.uid() and m.muted = p.author_id)
      order by p.pinned desc, p.created_at desc limit least(p_limit, 100)) x), '[]') end
$$;

-- ---------------------------------------------------------------------------
-- Check-ins (within 300 m during the event, or a ticket scan in Host mode), vibe reports, the Passport.
-- Coordinates are kept 30 days (ingest/src/notify.ts clears them) and never stored for teens.
-- ---------------------------------------------------------------------------
alter table venues add column neighborhood text check (neighborhood in ('east-dearborn', 'west-dearborn', 'downtown', 'fairlane', 'southend', 'camp-dearborn'));

create table check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  event_id uuid not null references events on delete cascade,
  -- The date of the event this check-in is for (its session start), so a series counts once per date.
  session_start timestamptz not null,
  method text not null check (method in ('geofence', 'ticket_scan', 'manual')),
  lat double precision,
  lng double precision,
  at timestamptz not null default now(),
  unique (user_id, event_id, session_start)
);
create index check_ins_user on check_ins (user_id, at desc);
alter table check_ins enable row level security;
create policy "own rows" on check_ins for select to authenticated using (user_id = auth.uid());

create table vibe_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  event_id uuid not null references events on delete cascade,
  crowd smallint check (crowd between 1 and 5),
  line smallint check (line between 1 and 5),
  energy smallint check (energy between 1 and 5),
  at timestamptz not null default now()
);
create index vibe_reports_event on vibe_reports (event_id, at desc);
alter table vibe_reports enable row level security;

create table stamps (
  code text primary key,
  name text not null,
  name_ar text not null,
  kind text not null check (kind in ('neighborhood', 'season', 'holiday', 'milestone')),
  neighborhood text,
  short text not null check (length(short) <= 3),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  limited boolean not null default false,
  sort_order int not null default 0
);
create table user_stamps (
  user_id uuid not null references auth.users on delete cascade,
  stamp_code text not null references stamps on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, stamp_code)
);
alter table stamps enable row level security;
alter table user_stamps enable row level security;
create policy "public read" on stamps for select using (true);
create policy "admin all" on stamps for all to authenticated using (is_admin()) with check (is_admin());
create policy "own rows" on user_stamps for select to authenticated using (user_id = auth.uid());

insert into stamps (code, name, name_ar, kind, neighborhood, short, color, limited, sort_order) values
  ('east-dearborn', 'East Dearborn', 'شرق ديربورن', 'neighborhood', 'east-dearborn', 'ED', '#FF5A3C', false, 1),
  ('west-dearborn', 'West Downtown', 'وسط المدينة الغربي', 'neighborhood', 'west-dearborn', 'WD', '#2EC4B6', false, 2),
  ('fairlane', 'Fairlane', 'فيرلين', 'neighborhood', 'fairlane', 'FL', '#4D7CFE', false, 3),
  ('downtown', 'Downtown', 'وسط المدينة', 'neighborhood', 'downtown', 'DT', '#B8A4FF', false, 4),
  ('southend', 'South End', 'ساوث إند', 'neighborhood', 'southend', 'SE', '#FFC145', false, 5),
  ('camp-dearborn', 'Camp Dearborn', 'كامب ديربورن', 'neighborhood', 'camp-dearborn', 'CD', '#7BD389', false, 6),
  ('spring-bloom', 'Spring Bloom', 'تفتّح الربيع', 'season', null, '★', '#7BD389', true, 10),
  ('summer-nights', 'Summer Nights', 'ليالي الصيف', 'season', null, '★', '#FFC145', true, 11),
  ('harvest-moon', 'Harvest Moon', 'قمر الحصاد', 'season', null, '★', '#FF8A3D', true, 12),
  ('first-snow', 'First Snow', 'الثلج الأول', 'season', null, '★', '#8CC8FF', true, 13),
  ('gratitude', 'Grateful', 'الامتنان', 'holiday', null, '★', '#F2B279', true, 20),
  ('bright-holidays', 'Merry & Bright', 'الأعياد المضيئة', 'holiday', null, '★', '#4FBF7F', true, 21),
  ('fireworks', 'Fireworks', 'الألعاب النارية', 'holiday', null, '★', '#B8A4FF', true, 22),
  ('ramadan-nights', 'Ramadan Nights', 'ليالي رمضان', 'holiday', null, '★', '#FFC145', true, 23),
  ('eid-mubarak', 'Eid Mubarak', 'عيد مبارك', 'holiday', null, '★', '#2EC4B6', true, 24),
  ('heritage', 'Heritage', 'التراث', 'holiday', null, '★', '#7BD389', true, 25),
  ('spooky-season', 'Spooky Season', 'موسم الرعب', 'holiday', null, '★', '#FF8A3D', true, 26);

create function award_stamp(p_user uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_code is null or not exists (select 1 from stamps where code = p_code) then return; end if;
  insert into user_stamps (user_id, stamp_code) values (p_user, p_code) on conflict do nothing;
  if found then
    perform add_activity(p_user, 'stamp_earned', 'utility',
      jsonb_build_object('stamp', (select jsonb_build_object('code', code, 'name', name, 'name_ar', name_ar) from stamps where code = p_code)), '/me');
  end if;
end $$;

/** The session of an event happening around now (from 30 minutes before it starts until it ends). */
create function live_session(p_event uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select s.st from events e,
  lateral (
    select e.starts_at as st, coalesce(e.ends_at, e.starts_at + interval '3 hours') as en where e.sessions is null
    union all
    select (x ->> 'starts_at')::timestamptz, coalesce((x ->> 'ends_at')::timestamptz, (x ->> 'starts_at')::timestamptz + interval '3 hours')
    from jsonb_array_elements(coalesce(e.sessions, '[]')) x where coalesce(x ->> 'status', 'scheduled') <> 'cancelled'
  ) s
  where e.id = p_event and e.status = 'scheduled' and e.review_status = 'published'
    and now() between s.st - interval '30 minutes' and s.en
  order by s.st desc limit 1
$$;

/** Distance in meters between two points (haversine). */
create function meters_between(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision) returns double precision
language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(power(sin(radians(b_lat - a_lat) / 2), 2) + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2)))
$$;

/** Check in at an event that's on now, within 300 m of its venue. Earns the venue's neighborhood stamp and today's season or holiday stamp. */
create function check_in(p_event uuid, p_lat double precision, p_lng double precision) returns text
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
  return 'ok';
end $$;

/** Vibe report from someone checked in now. */
create function report_vibe(p_event uuid, p_crowd int, p_line int, p_energy int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from check_ins where user_id = auth.uid() and event_id = p_event and session_start = live_session(p_event)) then
    raise exception 'Check in first to report the vibe.';
  end if;
  if exists (select 1 from vibe_reports where user_id = auth.uid() and event_id = p_event and at > now() - interval '15 minutes') then return; end if;
  insert into vibe_reports (user_id, event_id, crowd, line, energy) values (auth.uid(), p_event, p_crowd, p_line, p_energy);
end $$;

/** The vibe: only when 10 or more people reported in the last 30 minutes, so one person can't set it. */
create function event_vibe(p_event uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when count(distinct user_id) >= 10 then jsonb_build_object(
    'reports', count(distinct user_id), 'latest', max(at),
    'crowd', round(avg(crowd), 1), 'line', round(avg(line), 1), 'energy', round(avg(energy), 1)) end
  from vibe_reports where event_id = p_event and at > now() - interval '30 minutes'
$$;

/** Everything social on one event page: friends going, vibe, wall size, whether I'm checked in. */
create function event_social(p_event uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'friends', coalesce((select people from friends_going(array[p_event])), '[]'),
    'friend_count', coalesce((select friend_count from friends_going(array[p_event])), 0),
    'vibe', event_vibe(p_event),
    'wall_count', case when can_see_wall(p_event) then (select count(*) from posts where event_id = p_event and scope = 'event_wall' and moderation_state in ('visible', 'approved')) else 0 end,
    'checked_in', exists (select 1 from check_ins where user_id = auth.uid() and event_id = p_event and session_start = live_session(p_event)),
    'live', live_session(p_event) is not null,
    'following', exists (select 1 from organizer_follows f join events e on e.organizer_id = f.organizer_id where e.id = p_event and f.user_id = auth.uid())
  )
$$;

/** Passport: events checked in, neighborhoods, a monthly streak, stamps, level, and the friends-only leaderboard. */
create function my_passport() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select * from check_ins where user_id = auth.uid()),
  months as (select distinct date_trunc('month', at at time zone 'America/Detroit') m from mine),
  streak as (
    -- Consecutive months up to this one (or last month, if this month has none yet).
    select count(*) as n from (
      select m, row_number() over (order by m desc) as k from months
      where m <= date_trunc('month', now() at time zone 'America/Detroit')
    ) x
    where x.m = date_trunc('month', now() at time zone 'America/Detroit') - ((x.k - 1) || ' months')::interval
       or x.m = date_trunc('month', now() at time zone 'America/Detroit') - (x.k || ' months')::interval
  ),
  board as (
    select u.id, (select count(*) from check_ins c where c.user_id = u.id and c.at >= date_trunc('month', now())) * 10
             + (select count(*) from user_stamps s where s.user_id = u.id and s.earned_at >= date_trunc('month', now())) * 25 as pts
    from (select auth.uid() as id union select f from my_friend_ids() f) u
  )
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
    'leaderboard', coalesce((select jsonb_agg(person_json(b.id) || jsonb_build_object('pts', b.pts, 'me', b.id = auth.uid()) order by b.pts desc, b.id) from board b), '[]')
  )
$$;

-- ---------------------------------------------------------------------------
-- Circle feed: friends' going RSVPs (visible to friends), check-ins, plans that include me, stamps, posts and
-- live Moments. Muted and blocked people never show. Each item carries one action.
-- ---------------------------------------------------------------------------
create function circle_feed(p_limit int default 40) returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (
    select x as id from my_friend_ids() x
    where not exists (select 1 from user_mutes m where m.muter = auth.uid() and m.muted = x)
  ),
  items as (
    select 'going' as kind, s.user_id as who, s.event_id, null::uuid as ref, s.updated_at as at, null::jsonb as extra
    from saved_events s join f on f.id = s.user_id join profiles p on p.id = s.user_id
    where s.status = 'going' and s.visibility = 'friends' and not p.hide_from_friends_going and s.updated_at > now() - interval '14 days'
    union all
    select 'checkin', c.user_id, c.event_id, null, c.at, null from check_ins c join f on f.id = c.user_id where c.at > now() - interval '14 days'
    union all
    select 'stamp', us.user_id, null, null, us.earned_at, (select jsonb_build_object('name', name, 'name_ar', name_ar, 'code', code) from stamps where code = us.stamp_code)
    from user_stamps us join f on f.id = us.user_id where us.earned_at > now() - interval '14 days'
    union all
    select 'plan', cp.owner_id, null, cp.id, cp.created_at, jsonb_build_object('title', cp.title, 'locked', cp.locked_option_id is not null)
    from crew_plans cp join plan_members m on m.plan_id = cp.id and m.user_id = auth.uid()
    where cp.owner_id <> auth.uid() and cp.created_at > now() - interval '14 days'
    union all
    select case when p.scope = 'moment' then 'moment' else 'post' end, p.author_id, p.event_id, p.id, p.created_at, post_json(p)
    from posts p where p.scope in ('circle', 'moment') and p.moderation_state in ('visible', 'approved')
      and (p.author_id = auth.uid() or p.author_id in (select id from f))
      and (p.expires_at is null or p.expires_at > now())
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'person', person_json(i.who), 'event_id', i.event_id, 'ref', i.ref, 'at', i.at, 'extra', i.extra)
                            order by i.at desc), '[]')
  from (select * from items order by at desc limit least(p_limit, 100)) i
$$;

-- Moments photos: a public bucket with unguessable paths (<user id>/<random>.jpg), uploaded by their owner only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('moments', 'moments', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "moments upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "moments delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'moments' and (storage.foldername(name))[1] = auth.uid()::text);

-- Organizer staff (Owner, Editor, Door staff) for Host mode and the console.
create table org_members (
  organizer_id smallint not null references organizers on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  org_role text not null check (org_role in ('owner', 'editor', 'door_staff')),
  created_at timestamptz not null default now(),
  primary key (organizer_id, user_id)
);
alter table org_members enable row level security;
create policy "own rows" on org_members for select to authenticated using (user_id = auth.uid());
create policy "admin all" on org_members for all to authenticated using (is_admin()) with check (is_admin());

-- Every function above is for signed-in people; none is callable anonymously.
do $$
declare f text;
begin
  foreach f in array array[
    'my_friend_ids()', 'search_people(text, int)', 'send_friend_request(uuid)', 'respond_friend_request(uuid, boolean)', 'remove_friend(uuid)',
    'block_user(uuid)', 'unblock_user(uuid)', 'set_mute(uuid, boolean)', 'my_people()', 'friends_going(uuid[])', 'toggle_follow(smallint)',
    'my_activity(int)', 'mark_activity_read(uuid[])', 'create_plan(text, timestamptz, jsonb, uuid[])', 'invite_to_plan(uuid, uuid[])',
    'join_plan(uuid, boolean)', 'vote_plan(uuid, uuid)', 'lock_plan(uuid, uuid)', 'set_meetup(uuid, text)', 'offer_ride(uuid, int, text)',
    'claim_seat(uuid, boolean)', 'plan_detail(uuid)', 'my_plans()', 'create_post(text, text, uuid, text)', 'delete_post(uuid)',
    'report_post(uuid, text)', 'pin_post(uuid, boolean)', 'event_wall(uuid, int)', 'check_in(uuid, double precision, double precision)',
    'report_vibe(uuid, int, int, int)', 'my_passport()', 'circle_feed(int)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function event_social(uuid) to anon, authenticated;
