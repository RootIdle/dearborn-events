-- Usernames replace first and last names everywhere other people can see them.
-- Rules follow Instagram: lowercase letters, numbers, periods and underscores; up to 30 characters; no period at
-- the start or end or two in a row; unique; a name someone leaves is held for them for 14 days; two changes per 14 days.
-- Differences on purpose: at least 3 characters, at least one letter, nothing that looks like a web address.
-- Every rule is enforced here, so a modified app can't get around it. display_name stays private (email greetings).

alter table profiles add column if not exists username text;
alter table profiles add constraint profiles_username_format
  check (username is null or (username = lower(username) and username ~ '^[a-z0-9._]{3,30}$'));
create unique index if not exists profiles_username_key on profiles (username);

-- Nothing below is readable from the app: no policies, and only the functions at the end are callable.
create table username_reserved (compact text primary key, note text, created_at timestamptz not null default now());
create table username_terms (
  term text primary key,
  match text not null check (match in ('word', 'anywhere')) -- 'word': a whole part of the name; 'anywhere': inside it too
);
-- Innocent words containing an 'anywhere' term (the Scunthorpe problem).
create table username_term_exceptions (word text primary key);
create table username_history (
  id bigint generated always as identity primary key,
  username text not null,
  user_id uuid,           -- null once the account is deleted
  released_at timestamptz not null default now(),
  held_until timestamptz not null
);
create index username_history_name on username_history (username);
create index username_history_user on username_history (user_id, released_at);

alter table username_reserved enable row level security;
alter table username_terms enable row level security;
alter table username_term_exceptions enable row level security;
alter table username_history enable row level security;

-- "Explore_Dearborn" and "explore.dearborn" are the same name for these checks.
create function username_compact(p text) returns text language sql immutable set search_path = public as $$
  select regexp_replace(lower(p), '[._]', '', 'g');
$$;

-- "fuuuck" reads like "fuck".
create function username_collapse(p text) returns text language sql immutable set search_path = public as $$
  select regexp_replace(p, '(.)\1+', '\1', 'g');
$$;

-- Null when the name can be used, otherwise why not.
create function username_problem(p_name text, p_user uuid default null)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  n text := lower(trim(coalesce(p_name, '')));
  c text;
  leet_i text;
  leet_l text;
  forms text[];
  clean text[];
  parts text[];
  ex text;
begin
  -- Shape. ASCII only, which also rules out look-alike letters from other alphabets.
  if length(n) < 3 then return 'too_short'; end if;
  if length(n) > 30 then return 'too_long'; end if;
  if n !~ '^[a-z0-9._]+$' then return 'characters'; end if;
  if n ~ '^\.' or n ~ '\.$' or n ~ '\.\.' then return 'periods'; end if;
  if n !~ '[a-z]' then return 'needs_letter'; end if;
  if n ~ '\.(com|net|org|gov|edu|info|biz|xyz|app)$' then return 'looks_like_link'; end if;

  c := username_compact(n);
  leet_i := translate(c, '0134578', 'oieastb');
  leet_l := translate(c, '0134578', 'oleastb');
  forms := array[c, leet_i, leet_l];

  -- Language: spellings with numbers and stretched letters count too. Exceptions come out first.
  clean := forms;
  for ex in select word from username_term_exceptions loop
    clean := array(select replace(f, ex, '') from unnest(clean) f);
  end loop;
  parts := regexp_split_to_array(n, '[._]+')
    || regexp_split_to_array(n, '[._0-9]+')
    || regexp_split_to_array(translate(n, '0134578', 'oieastb'), '[._]+')
    || regexp_split_to_array(translate(n, '0134578', 'oleastb'), '[._]+');

  if exists (
    select 1 from username_terms t, unnest(clean) f
    where t.match = 'anywhere'
      and (position(t.term in f) > 0
           or (length(username_collapse(t.term)) >= 4 and position(username_collapse(t.term) in username_collapse(f)) > 0))
  ) or exists (
    select 1 from username_terms t
    where t.term = any(forms) or t.term = any(parts)
       or (t.term ~ '^[a-z]+$' and length(username_collapse(t.term)) >= 4
           and username_collapse(t.term) = any(array(select username_collapse(x) from unnest(parts || forms) x)))
  ) then
    return 'not_allowed';
  end if;

  -- Official-looking names.
  if exists (select 1 from username_reserved r where r.compact = any(forms))
     or exists (
       select 1 from unnest(forms) f
       where f like '%exploredearborn%' or f like '%cityofdearborn%' or f like '%spectecle%'
          or f ~ '^(admin|administrator|moderator)' or f ~ '(admin|administrator|moderator)$'
          or (f like '%dearborn%' and f ~ '(official|admin|support|mayor|police|fire|gov|council|clerk|staff|team|cityhall)')
     ) then
    return 'reserved';
  end if;

  if exists (select 1 from profiles where username = n and id is distinct from p_user) then return 'taken'; end if;
  -- Left by someone recently: only they can take it back for now.
  if exists (select 1 from username_history h where h.username = n and h.held_until > now() and h.user_id is distinct from p_user) then
    return 'taken';
  end if;
  return null;
end;
$$;

-- The live check under the text box. Null means it's free.
create function username_status(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if lower(trim(p_name)) = (select username from profiles where id = auth.uid()) then return null; end if;
  return username_problem(p_name, auth.uid());
end;
$$;

-- Returns null when saved, otherwise why not.
create function set_my_username(p_name text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  n text := lower(trim(coalesce(p_name, '')));
  v_current text;
  v_problem text;
begin
  if v_me is null then raise exception 'sign in first'; end if;
  select username into v_current from profiles where id = v_me for update;
  if not found then raise exception 'no profile'; end if;
  if n = v_current then return null; end if;
  v_problem := username_problem(n, v_me);
  if v_problem is not null then return v_problem; end if;
  if v_current is not null
     and (select count(*) from username_history where user_id = v_me and released_at > now() - interval '14 days') >= 2 then
    return 'cooldown';
  end if;
  begin
    update profiles set username = n where id = v_me;
  exception when unique_violation then
    return 'taken';
  end;
  if v_current is not null then
    insert into username_history (username, user_id, held_until) values (v_current, v_me, now() + interval '14 days');
  end if;
  return null;
end;
$$;

-- A deleted account's name stays out of reach for 30 days, so nobody can step straight into it.
create function username_hold_on_delete() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.username is not null then
    insert into username_history (username, user_id, held_until) values (old.username, null, now() + interval '30 days');
  end if;
  update username_history set user_id = null where user_id = old.id;
  return old;
end;
$$;
create trigger profiles_username_hold before delete on profiles for each row execute function username_hold_on_delete();

revoke all on function username_compact(text) from public, anon, authenticated;
revoke all on function username_collapse(text) from public, anon, authenticated;
revoke all on function username_problem(text, uuid) from public, anon, authenticated;
revoke all on function username_hold_on_delete() from public, anon, authenticated;
revoke all on function username_status(text) from public, anon;
revoke all on function set_my_username(text) from public, anon;
grant execute on function username_status(text) to authenticated;
grant execute on function set_my_username(text) to authenticated;

-- Going lists show usernames only. People without one are still counted but aren't listed.
create or replace function event_attendees(p_event_id uuid, p_limit int default 50)
returns table (name text, avatar_url text, is_me boolean, person text, hearts int, hearted boolean)
language sql stable security definer set search_path = public as $$
  select
    p.username as name,
    p.avatar_url,
    coalesce(s.user_id = auth.uid(), false) as is_me,
    attendee_token(p_event_id, s.user_id) as person,
    (select count(*)::int from attendee_hearts h where h.event_id = p_event_id and h.to_user = s.user_id) as hearts,
    coalesce(exists (select 1 from attendee_hearts h where h.event_id = p_event_id and h.to_user = s.user_id and h.from_user = auth.uid()), false)
  from saved_events s
  join profiles p on p.id = s.user_id
  where s.event_id = p_event_id
    and s.status = 'going'
    and p.username is not null
    and (p.show_attendance or s.user_id = auth.uid())
    and not exists (
      select 1 from user_blocks b
      where (b.blocker = auth.uid() and b.blocked = s.user_id) or (b.blocker = s.user_id and b.blocked = auth.uid())
    )
  order by (s.user_id = auth.uid()) desc, s.updated_at desc
  limit least(p_limit, 100);
$$;
grant execute on function event_attendees(uuid, int) to anon, authenticated;

create or replace function report_attendee(p_event_id uuid, p_person text, p_reason text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_them uuid := attendee_user(p_event_id, p_person);
  v_prof profiles;
begin
  if v_me is null then raise exception 'sign in first'; end if;
  if v_them is null or v_them = v_me then raise exception 'not on the list'; end if;
  select * into v_prof from profiles where id = v_them;
  insert into user_reports (reporter, reported, event_id, reason, name_seen, photo_seen)
  values (v_me, v_them, p_event_id, p_reason, v_prof.username, v_prof.avatar_url)
  on conflict (reporter, reported) do update
    set reason = excluded.reason, event_id = excluded.event_id, name_seen = excluded.name_seen,
        photo_seen = excluded.photo_seen, created_at = now(), resolved_at = null, resolution = null;
  if p_reason = 'photo' and v_prof.avatar_url is not null and (
    select count(distinct reporter) from user_reports where reported = v_them and reason = 'photo' and resolved_at is null
  ) >= 2 then
    update profiles set avatar_url = null where id = v_them;
  end if;
end;
$$;

-- Portal: 'username' removes a reported username (slander and anything else a word list can't catch) and retires it.
create or replace function resolve_user_report(p_report uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_them uuid;
  v_name text;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  select reported into v_them from user_reports where id = p_report;
  if v_them is null then raise exception 'no such report'; end if;
  if p_action = 'photo' then
    update profiles set avatar_url = null where id = v_them;
  elsif p_action = 'hide' then
    update profiles set show_attendance = false, avatar_url = null where id = v_them;
  elsif p_action = 'username' then
    select username into v_name from profiles where id = v_them;
    if v_name is not null then
      insert into username_reserved (compact, note) values (username_compact(v_name), 'removed after a report') on conflict do nothing;
      update profiles set username = null where id = v_them;
    end if;
  elsif p_action <> 'dismiss' then
    raise exception 'unknown action';
  end if;
  -- One decision closes every open report about them.
  update user_reports set resolved_at = now(), resolution = p_action where reported = v_them and resolved_at is null;
end;
$$;

-- Portal: give someone a name (reserved ones included, for the real organization) or clear it (null).
create function admin_set_username(p_user uuid, p_name text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  n text := nullif(lower(trim(coalesce(p_name, ''))), '');
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  update profiles set username = n where id = p_user;
  perform audit('set_username', 'users', p_user::text, jsonb_build_object('username', n));
end;
$$;
revoke all on function admin_set_username(uuid, text) from public, anon;
grant execute on function admin_set_username(uuid, text) to authenticated;

drop function if exists admin_list_users(text, int, int);
create function admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, username text, first_name text, last_name text, display_name text, show_attendance boolean, created_at timestamptz,
               last_sign_in_at timestamptz, last_active_at timestamptz, banned_until timestamptz, saves bigint, likes bigint, is_admin boolean, total bigint)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query
    with matched as (
      select u.* from auth.users u left join profiles p on p.id = u.id
      where p_search is null or p_search = ''
         or u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%' or p.username ilike '%' || p_search || '%'
    )
    select m.id, m.email::text, p.username, p.first_name, p.last_name, p.display_name, p.show_attendance, m.created_at, m.last_sign_in_at, p.last_active_at,
      m.banned_until,
      (select count(*) from saved_events s where s.user_id = m.id),
      (select count(*) from event_likes l where l.user_id = m.id),
      exists (select 1 from admins a where a.email = lower(m.email)),
      (select count(*) from matched)
    from matched m left join profiles p on p.id = m.id
    order by m.created_at desc
    limit least(p_limit, 200) offset greatest(p_offset, 0);
end;
$$;
revoke all on function admin_list_users(text, int, int) from public, anon;
grant execute on function admin_list_users(text, int, int) to authenticated;

-- Reserved. Assign one to its real owner in the portal.
insert into username_reserved (compact, note)
select username_compact(x), 'the app' from unnest(array[
  'explore_dearborn', 'exploredearborn', 'explore.dearborn.app', 'exploredearbornapp', 'spectecle', 'app_review', 'appreview'
]) x on conflict do nothing;
insert into username_reserved (compact, note)
select username_compact(x), 'city and public services' from unnest(array[
  'city_of_dearborn', 'cityofdearborn', 'dearborn', 'dearborn_mi', 'dearborn_michigan', 'dearborngov', 'dearborn_city', 'citydearborn',
  'mayor_of_dearborn', 'dearborn_mayor', 'abdullah_hammoud', 'mayor_hammoud', 'dearborn_police', 'dearborn_pd', 'dearbornpd',
  'dearborn_fire', 'dearborn_fd', 'dearbornfd', 'dearborn_city_council', 'dearborn_clerk', 'dearborn_parks', 'dearbornparks',
  'dearborn_recreation', 'dearborn_library', 'dearbornlibrary', 'dearborn_public_library', 'henry_ford_centennial_library',
  'dearborn_public_schools', 'dearborn_schools', 'dearborn_dps', 'dearborn_public_works', 'dearborn_dpw', 'wayne_county', 'state_of_michigan'
]) x on conflict do nothing;
insert into username_reserved (compact, note)
select username_compact(x), 'local organizations and places' from unnest(array[
  'the_henry_ford', 'thehenryford', 'henry_ford', 'henryford', 'henry_ford_museum', 'greenfield_village', 'greenfieldvillage',
  'the_center', 'ford_community_center', 'ford_performing_arts', 'guido_theater', 'michael_a_guido_theater', 'dearborn_theater', 'dearborntheater',
  'camp_dearborn', 'campdearborn', 'dearborn_ice_skating_center', 'dearborn_symphony', 'dearbornsymphony', 'dearborn_historical_museum',
  'dearbornhistoricalmuseum', 'dearborn_chamber', 'dearbornchamber', 'dearborn_area_chamber', 'friends_of_the_rouge', 'fotmichigan',
  'mi_bright_lights', 'mibrightlights', 'downtown_dearborn', 'west_dearborn', 'east_dearborn', 'ford', 'ford_motor', 'ford_motor_company',
  'arab_american_national_museum', 'accessonline', 'umich_dearborn', 'um_dearborn', 'henry_ford_college'
]) x on conflict do nothing;
insert into username_reserved (compact, note)
select username_compact(x), 'system and staff' from unnest(array[
  'admin', 'administrator', 'moderator', 'mod', 'mods', 'root', 'system', 'sysadmin', 'superuser', 'official', 'staff', 'team', 'support', 'help',
  'helpdesk', 'security', 'abuse', 'postmaster', 'webmaster', 'hostmaster', 'info', 'contact', 'hello', 'billing', 'legal', 'privacy', 'terms',
  'press', 'news', 'api', 'www', 'app', 'apps', 'guest', 'anonymous', 'unknown', 'user', 'users', 'username', 'deleted', 'removed', 'null', 'undefined',
  'none', 'everyone', 'here', 'all', 'test', 'tester', 'apple', 'appstore', 'google', 'instagram', 'facebook', 'meta', 'tiktok', 'twitter', 'youtube',
  'snapchat', 'whatsapp', 'eventbrite', 'ticketmaster', 'discover', 'explore', 'events', 'tickets', 'profile', 'settings'
]) x on conflict do nothing;

-- Kept deliberately short and specific: a long list blocks real names. Add to it from the database as needed.
insert into username_terms (term, match) select x, 'anywhere' from unnest(array[
  'fuck', 'fvck', 'phuck', 'cunt', 'bitch', 'nigger', 'nigga', 'niglet', 'faggot', 'retard', 'bullshit', 'dipshit', 'shithead', 'horseshit', 'asshole', 'dumbass', 'jackass',
  'dickhead', 'cocksucker', 'blowjob', 'handjob', 'pornhub', 'gangbang', 'jizz', 'dildo', 'masturbat', 'pedophil', 'paedophil', 'pedofil', 'molester',
  'whitepower', 'whitesupremac', 'heilhitler', 'hitler', 'neonazi', 'kukluxklan', 'kkk', '1488', 'wetback', 'towelhead', 'raghead', 'cameljockey', 'sandnigger',
  'sharmouta', 'sharmoota', 'sharmuta', 'sharmota', 'kosomak', 'kusomak', 'kosomk', 'koskhtak', 'kuskhtak', 'kosokhtak', 'ibnelkalb', 'ibnkalb',
  'manyak', 'manyouk', 'ayrifik', 'ayreefeek', 'ayrfeek'
]) x on conflict do nothing;
insert into username_terms (term, match) select x, 'word' from unnest(array[
  'fuk', 'shit', 'shits', 'shitty', 'shitter', 'ass', 'asses', 'dick', 'dicks', 'cock', 'cocks', 'pussy', 'tits', 'titty', 'boobs', 'cum', 'sex', 'porn', 'porno',
  'xxx', 'nude', 'nudes', 'anal', 'anus', 'penis', 'vagina', 'whore', 'whores', 'slut', 'sluts', 'bastard', 'piss', 'fag', 'fags', 'dyke', 'tranny',
  'kike', 'spic', 'chink', 'gook', 'beaner', 'coon', 'muzzie', 'nazi', 'nazis', 'rape', 'raped', 'rapist', 'qahba', 'gahba', 'kahba', 'kuss', 'zebi', 'teezak', 'tizak'
]) x on conflict do nothing;
insert into username_term_exceptions (word) values ('scunthorpe'), ('retardant') on conflict do nothing;

-- The App Review demo account keeps working without a prompt.
update profiles set username = 'app_review'
where id in (select id from auth.users where lower(email) = 'appreview@exploredearborn.com');
