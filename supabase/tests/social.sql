-- Social layer checks (local database only). Run:
--   docker exec -i supabase_db_dearborn-events psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/social.sql
-- Everything runs in one transaction that is rolled back, so nothing is left behind.
begin;

create temp table r (n serial, check_name text, ok boolean, detail text);
grant all on r to authenticated;
grant usage on sequence r_n_seq to authenticated;

-- Test people: A and B adults, T a teen. Test User naming per the spec.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-a000-00000000000a', 'test1@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-00000000000b', 'test2@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-00000000000c', 'test3@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-a000-00000000000d', 'test4@example.com', 'authenticated', 'authenticated');
update profiles set username = 'sqltest_user_1', birth_year = 1990 where id = '00000000-0000-4000-a000-00000000000a';
update profiles set username = 'sqltest_user_2', birth_year = 1992 where id = '00000000-0000-4000-a000-00000000000b';
update profiles set username = 'sqltest_user_3', birth_year = extract(year from now())::int - 15 where id = '00000000-0000-4000-a000-00000000000c';
update profiles set username = 'sqltest_user_4', birth_year = 1985 where id = '00000000-0000-4000-a000-00000000000d';

-- A live event at a venue with coordinates, and two future ones for a plan.
insert into venues (id, name, address, lat, lng, match_key, neighborhood) values (990001, 'Test Hall', '1 Test St', 42.3, -83.2, 'test:hall', 'east-dearborn');
insert into events (id, source_id, external_uid, title, starts_at, ends_at, dedupe_hash, venue_id, review_status) values
  ('00000000-0000-4000-b000-000000000001', 6, 't1', 'Test Live', now() - interval '1 hour', now() + interval '2 hours', 'test:1', 990001, 'published'),
  ('00000000-0000-4000-b000-000000000002', 6, 't2', 'Test Later', now() + interval '3 days', null, 'test:2', 990001, 'published'),
  ('00000000-0000-4000-b000-000000000003', 6, 't3', 'Test Sooner', now() + interval '2 days', null, 'test:3', 990001, 'published');

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', u, true);
$$;
create function pg_temp.ok(name text, cond boolean, detail text default null) returns void language sql as $$
  insert into r (check_name, ok, detail) values (name, coalesce(cond, false), detail);
$$;

create function pg_temp.opt(ev text) returns uuid language sql as $$
  select (o ->> 'id')::uuid from jsonb_array_elements(plan_detail(current_setting('t.plan')::uuid) -> 'options') o where o ->> 'event_id' = ev
$$;

set local role authenticated;

-- Friends
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select pg_temp.ok('request sent', send_friend_request('00000000-0000-4000-a000-00000000000b') = 'requested');
do $$ begin perform send_friend_request('00000000-0000-4000-a000-00000000000c'); perform pg_temp.ok('adult to teen refused', false);
exception when others then perform pg_temp.ok('adult to teen refused', sqlerrm like '%can’t receive%'); end $$;
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select pg_temp.ok('B sees the request', jsonb_array_length(my_people() -> 'incoming') = 1);
select pg_temp.ok('B got activity', (select count(*) from my_activity() where type = 'friend_request') = 1);
select respond_friend_request('00000000-0000-4000-a000-00000000000a', true);
select pg_temp.ok('friends now', are_friends('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-00000000000b'));
select pg_temp.ok('search shows friend', (select relation from search_people('sqltest_user_1')) = 'friend');
select pg_temp.ok('B cannot read A''s profile row directly', (select count(*) from profiles where id = '00000000-0000-4000-a000-00000000000a') = 0);
-- D friends with B too (so B has 2 friends going later)
select pg_temp.as_user('00000000-0000-4000-a000-00000000000d');
select send_friend_request('00000000-0000-4000-a000-00000000000b');
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select respond_friend_request('00000000-0000-4000-a000-00000000000d', true);

-- Friends going: A and D go (visible to friends); B sees 2, and gets one bundled activity row.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
insert into saved_events (user_id, event_id, status) values ('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-b000-000000000002', 'going');
select pg_temp.as_user('00000000-0000-4000-a000-00000000000d');
insert into saved_events (user_id, event_id, status) values ('00000000-0000-4000-a000-00000000000d', '00000000-0000-4000-b000-000000000002', 'going');
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select pg_temp.ok('B sees 2 friends going', (select friend_count from friends_going(array['00000000-0000-4000-b000-000000000002'::uuid])) = 2);
select pg_temp.ok('one bundled friends-going row', (select count(*) from my_activity() where type = 'friends_going') = 1);
-- A goes private: B sees 1
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
update saved_events set visibility = 'private' where user_id = '00000000-0000-4000-a000-00000000000a';
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select pg_temp.ok('private RSVP hidden', (select friend_count from friends_going(array['00000000-0000-4000-b000-000000000002'::uuid])) = 1);

-- Crew plan: B creates with A, two options; one vote each makes a tie that goes to the sooner event.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select set_config('t.plan', create_plan('Test night', now() + interval '1 day',
  '[{"event_id":"00000000-0000-4000-b000-000000000002"},{"event_id":"00000000-0000-4000-b000-000000000003"}]',
  array['00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-00000000000c']::uuid[])::text, true);
select pg_temp.ok('non-friend not invited', (select jsonb_array_length(plan_detail(current_setting('t.plan')::uuid) -> 'members')) = 2);
select vote_plan(current_setting('t.plan')::uuid, pg_temp.opt('00000000-0000-4000-b000-000000000002'));
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select pg_temp.ok('A invited', (select count(*) from my_activity() where type = 'plan_invite') = 1);
select vote_plan(current_setting('t.plan')::uuid, pg_temp.opt('00000000-0000-4000-b000-000000000003'));
do $$ begin perform lock_plan(current_setting('t.plan')::uuid); perform pg_temp.ok('non-owner cannot lock early', false);
exception when others then perform pg_temp.ok('non-owner cannot lock early', true); end $$;
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select lock_plan(current_setting('t.plan')::uuid);
select pg_temp.ok('tie goes to the earliest event', (plan_detail(current_setting('t.plan')::uuid) ->> 'locked_option_id')::uuid = pg_temp.opt('00000000-0000-4000-b000-000000000003'));
-- Roll call: B is here, A on the way; the crew stamp lands only when everyone who joined is here.
select pg_temp.ok('not everyone here yet', set_plan_status(current_setting('t.plan')::uuid, 'here') = false);
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select set_plan_status(current_setting('t.plan')::uuid, 'on_way');
select pg_temp.ok('status shows', exists (select 1 from jsonb_array_elements(plan_detail(current_setting('t.plan')::uuid) -> 'members') m where m ->> 'status' = 'on_way'));
select pg_temp.ok('everyone here', set_plan_status(current_setting('t.plan')::uuid, 'here') = true);
select pg_temp.ok('crew stamp earned', exists (select 1 from jsonb_array_elements(my_passport() -> 'stamps') x where x ->> 'code' = 'crew-night' and x ->> 'earned_at' is not null));
select pg_temp.as_user('00000000-0000-4000-a000-00000000000d');
select pg_temp.ok('outsider sees nothing', plan_detail(current_setting('t.plan')::uuid) is null);

-- Posts: blocked word refused; 3 reports hide a post.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
do $$ begin perform create_post('circle', 'you are a bitch'); perform pg_temp.ok('blocked word refused', false);
exception when others then perform pg_temp.ok('blocked word refused', sqlerrm like '%friendly%'); end $$;
select set_config('t.post', create_post('circle', 'See you at the lights')::text, true);
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select pg_temp.ok('friend sees post in Circle', (select count(*) from jsonb_array_elements(circle_feed()) x where x ->> 'kind' = 'post') = 1);
select report_post(current_setting('t.post')::uuid, 'spam');
select pg_temp.as_user('00000000-0000-4000-a000-00000000000d');
select report_post(current_setting('t.post')::uuid, 'spam');
select pg_temp.as_user('00000000-0000-4000-a000-00000000000c');
select report_post(current_setting('t.post')::uuid, 'other');
reset role;
select pg_temp.ok('auto-hidden at 3 reports', (select moderation_state from posts where id = current_setting('t.post')::uuid) = 'auto_hidden');
set local role authenticated;

-- Wall: locked without an RSVP.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000c');
select pg_temp.ok('wall locked without RSVP', event_wall('00000000-0000-4000-b000-000000000002') is null);

-- Check-in: too far, then close; the teen's coordinates are not stored; stamps awarded.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select pg_temp.ok('too far', check_in('00000000-0000-4000-b000-000000000001', 42.31, -83.2) = 'too_far');
select pg_temp.ok('checked in', check_in('00000000-0000-4000-b000-000000000001', 42.3001, -83.2001) = 'ok');
select pg_temp.ok('neighborhood stamp', (my_passport() ->> 'neighborhoods')::int = 1);
select pg_temp.ok('passport counts', (my_passport() ->> 'events')::int = 1);
select pg_temp.as_user('00000000-0000-4000-a000-00000000000c');
select check_in('00000000-0000-4000-b000-000000000001', 42.3, -83.2);
reset role;
select pg_temp.ok('teen coordinates not stored', (select lat is null from check_ins where user_id = '00000000-0000-4000-a000-00000000000c'));
set local role authenticated;
select pg_temp.as_user('00000000-0000-4000-a000-00000000000c');
do $$ begin perform offer_ride(current_setting('t.plan')::uuid, 2); perform pg_temp.ok('teen cannot offer rides', false);
exception when others then perform pg_temp.ok('teen cannot offer rides', true); end $$;

-- Vibe needs 10 reporters.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select report_vibe('00000000-0000-4000-b000-000000000001', 4, 2, 5);
select pg_temp.ok('vibe hidden under 10', event_vibe('00000000-0000-4000-b000-000000000001') is null);

-- Block: hides both ways and ends the friendship.
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select block_user('00000000-0000-4000-a000-00000000000a');
select pg_temp.ok('block ends friendship', not are_friends('00000000-0000-4000-a000-00000000000a', '00000000-0000-4000-a000-00000000000b'));
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select pg_temp.ok('blocked person not searchable', (select count(*) from search_people('sqltest_user_2')) = 0);

-- Host mode: D is door staff for the organizer; checks in C (who has an RSVP) by code, not A (no RSVP).
reset role;
insert into organizers (id, slug, name) values (32000, 'test-org', 'Test Org');
update events set organizer_id = 32000 where id = '00000000-0000-4000-b000-000000000001';
insert into org_members (organizer_id, user_id, org_role) values (32000, '00000000-0000-4000-a000-00000000000d', 'door_staff');
insert into saved_events (user_id, event_id, status) values ('00000000-0000-4000-a000-00000000000b', '00000000-0000-4000-b000-000000000001', 'going');
set local role authenticated;
select pg_temp.as_user('00000000-0000-4000-a000-00000000000b');
select set_config('t.code', my_checkin_code('00000000-0000-4000-b000-000000000001'), true);
select pg_temp.ok('attendee has a code', length(current_setting('t.code')) = 8);
select pg_temp.as_user('00000000-0000-4000-a000-00000000000a');
select pg_temp.ok('no code without RSVP', my_checkin_code('00000000-0000-4000-b000-000000000003') is null);
do $$ begin perform host_check_in('00000000-0000-4000-b000-000000000001', 'XXXX'); perform pg_temp.ok('non-staff cannot scan', false);
exception when others then perform pg_temp.ok('non-staff cannot scan', true); end $$;
select pg_temp.as_user('00000000-0000-4000-a000-00000000000d');
select pg_temp.ok('wrong code', host_check_in('00000000-0000-4000-b000-000000000001', 'ZZZZ0000') ->> 'result' = 'invalid');
select pg_temp.ok('scan checks in', host_check_in('00000000-0000-4000-b000-000000000001', lower(current_setting('t.code'))) ->> 'result' = 'ok');
select pg_temp.ok('second scan says already', host_check_in('00000000-0000-4000-b000-000000000001', current_setting('t.code')) ->> 'result' = 'already');
select pg_temp.ok('counter', (host_summary('00000000-0000-4000-b000-000000000001') ->> 'checked_in')::int >= 1);
do $$ begin perform host_post_update('00000000-0000-4000-b000-000000000001', 'Doors open now'); perform pg_temp.ok('door staff cannot post updates', false);
exception when others then perform pg_temp.ok('door staff cannot post updates', true); end $$;

reset role;
select n, case when ok then 'PASS' else 'FAIL' end as result, check_name, coalesce(detail, '') from r order by n;
rollback;
