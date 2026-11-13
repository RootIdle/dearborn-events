-- The Circle (Desktop\Explore Dearborn\Social Circle Changes\circle\HANDOFF.md):
--   Dearborn Pulse  short tips about parking, lines, crowds, roads, weather and sold-out items at an event, seen by
--                   everyone. Expire 3 hours after posting or when the event ends, whichever is first. Confirmed by
--                   "Still true" votes, hidden by "Not anymore" votes or 3 reports. Never tied to anyone's location.
--   Your circle     up to 25 friends (mutual: a request or an invite link, then accept), their plans and activity.
--   Guide level     counts tips that 3+ people confirmed, per calendar month.
--   Moderation      blocked words (curse words, slurs, insults, accusations, English and Arabic, with l33t spellings),
--                   phone numbers, license plates and @handles are refused before a tip is saved; reports on tips,
--                   plans and people; bans. Every rule is enforced here, not only in the app.
-- Circle posts and Moments are gone from the app; their tables stay so old rows can be reviewed or deleted.

-- ---------------------------------------------------------------------------
-- Bans: a banned person can't post, vote, plan or add anyone, is signed out, and their tips disappear.
-- ---------------------------------------------------------------------------
alter table profiles add column banned_at timestamptz;
alter table profiles add column banned_reason text;
-- 3 reports on a person hide their tips until a moderator looks.
alter table profiles add column tips_hidden_at timestamptz;

/** Banned here (profiles.banned_at) or by the portal's existing account ban (auth.users.banned_until). */
create function is_banned(p_user uuid) returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce((select banned_at is not null from profiles where id = p_user), false)
      or coalesce((select banned_until > now() from auth.users where id = p_user), false)
$$;

create function refuse_banned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and is_banned(auth.uid()) then
    raise exception 'banned' using hint = 'This account can’t post or add people.';
  end if;
  return new;
end $$;

create trigger friendships_banned before insert on friendships for each row execute function refuse_banned();
create trigger crew_plans_banned before insert on crew_plans for each row execute function refuse_banned();
create trigger plan_votes_banned before insert or update on plan_votes for each row execute function refuse_banned();
create trigger posts_banned before insert on posts for each row execute function refuse_banned();

-- ---------------------------------------------------------------------------
-- Circle size: 25 people. People who already have more keep them, but can't add anyone until they're under.
-- ---------------------------------------------------------------------------
create function circle_size(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from friendships f
  where f.status = 'accepted' and p_user in (f.requester, f.addressee) and not blocked_between(f.requester, f.addressee)
$$;

create function circle_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' or old.status <> 'accepted') then
    if circle_size(new.requester) >= 25 then
      raise exception 'circle_full' using hint = case when new.requester = auth.uid() then 'mine' else 'theirs' end;
    end if;
    if new.status = 'accepted' and circle_size(new.addressee) >= 25 then
      raise exception 'circle_full' using hint = case when new.addressee = auth.uid() then 'mine' else 'theirs' end;
    end if;
  end if;
  return new;
end $$;
create trigger friendships_cap before insert or update of status on friendships for each row execute function circle_cap();

-- ---------------------------------------------------------------------------
-- Invite links: exploredearborn.com/i/<code>. Good for 7 days and up to 25 people; opening one and tapping
-- Join makes you friends with whoever shared it (they asked, you accepted). No contact-book upload.
-- ---------------------------------------------------------------------------
create table circle_invites (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  inviter uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  uses int not null default 0
);
create index circle_invites_inviter on circle_invites (inviter, created_at desc);
alter table circle_invites enable row level security;
create trigger circle_invites_banned before insert on circle_invites for each row execute function refuse_banned();

/** My invite link code: the current one if it still has days left, else a new one. */
create function circle_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c text;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if not exists (select 1 from profiles where id = me and username is not null) then raise exception 'Choose a username first.'; end if;
  select code into c from circle_invites where inviter = me and expires_at > now() + interval '1 day' and uses < 25 order by created_at desc limit 1;
  if c is not null then return c; end if;
  loop
    c := (select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') from generate_series(1, 8));
    begin
      insert into circle_invites (code, inviter) values (c, me);
      return c;
    exception when unique_violation then
      -- try another
    end;
  end loop;
end $$;

/** Who sent an invite, for the Join screen (username and photo only). */
create function circle_invite_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('person', person_json(i.inviter), 'valid', i.expires_at > now() and i.uses < 25 and not is_banned(i.inviter),
                            'is_me', i.inviter = auth.uid(), 'friends', are_friends(auth.uid(), i.inviter))
  from circle_invites i where i.code = upper(trim(p_code))
    and (auth.uid() is null or not blocked_between(auth.uid(), i.inviter))
$$;

create function accept_circle_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  i circle_invites;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if not exists (select 1 from profiles where id = me and username is not null) then raise exception 'Choose a username first.'; end if;
  select * into i from circle_invites where code = upper(trim(p_code)) for update;
  if i.code is null or i.expires_at <= now() or i.uses >= 25 or is_banned(i.inviter) or blocked_between(me, i.inviter) then
    raise exception 'invite_invalid';
  end if;
  if i.inviter = me then raise exception 'invite_own'; end if;
  if not are_friends(me, i.inviter) then
    delete from friendships where (requester = me and addressee = i.inviter) or (requester = i.inviter and addressee = me);
    insert into friendships (requester, addressee, status, responded_at) values (i.inviter, me, 'accepted', now());
    update circle_invites set uses = uses + 1 where code = i.code;
    perform add_activity(i.inviter, 'friend_accepted', 'social', jsonb_build_object('person', person_json(me)), '/circle');
  end if;
  return person_json(i.inviter);
end $$;

-- ---------------------------------------------------------------------------
-- Words a tip can't use. username_terms (shared with usernames and posts) has the slurs; this adds curse words,
-- insults and accusations about people, in English and Arabic. 'word' matches whole words; 'anywhere' inside words.
-- Admins add more in the portal; tips that use a newly added word are removed on the next sweep.
-- ---------------------------------------------------------------------------
create table tip_terms (
  term text primary key check (term = lower(term)),
  match text not null default 'word' check (match in ('word', 'anywhere'))
);
alter table tip_terms enable row level security;
create policy "admin all" on tip_terms for all to authenticated using (is_admin()) with check (is_admin());

insert into tip_terms (term, match) select x, 'anywhere' from unnest(array[
  'fuck', 'fuk', 'fck', 'shit', 'bitch', 'biatch', 'cunt', 'asshole', 'bastard', 'dickhead', 'motherf', 'mofo', 'wtf', 'stfu', 'bullshit',
  'pussy', 'whore', 'skank', 'retard', 'nigg', 'faggot', 'tranny', 'kike', 'spic', 'wetback', 'raghead', 'towelhead', 'sandnig',
  'camel jockey', 'terrorist', 'jihadi', 'zionazi', 'islamophob', 'antisemit'
]) x on conflict do nothing;
insert into tip_terms (term, match) select x, 'word' from unnest(array[
  -- curse words and insults
  'ass', 'arse', 'damn', 'dammit', 'goddamn', 'hell', 'crap', 'piss', 'pissed', 'dick', 'dicks', 'cock', 'prick', 'twat', 'wanker', 'bollocks',
  'idiot', 'idiots', 'moron', 'morons', 'stupid', 'dumb', 'dumbass', 'loser', 'losers', 'scum', 'scumbag', 'thug', 'thugs',
  'ghetto', 'savages', 'vermin', 'freak', 'freaks', 'creep', 'creeps', 'sleazy', 'hoes', 'thot', 'simp',
  -- accusations about people or businesses (slander)
  'liar', 'liars', 'lying', 'thief', 'thieves', 'stole', 'stealing', 'scam', 'scams', 'scammer', 'scammers', 'fraud', 'frauds', 'crook', 'crooks',
  'criminal', 'criminals', 'corrupt', 'racist', 'racists', 'bigot', 'bigots', 'pedo', 'pedos', 'pervert', 'perverts', 'rapist', 'molester',
  'drunk', 'druggie', 'junkie', 'drug dealer', 'cheat', 'cheater', 'cheaters', 'ripoff', 'rip-off', 'shady',
  -- threats (only unambiguous ones: 'dead end', 'killing it' and 'the food was bomb' are fine)
  'kill you', 'kill him', 'kill her', 'kill them', 'shoot you', 'stab', 'gonna die',
  -- Arabic (whole words, with and without ال)
  'كس', 'كسك', 'كسمك', 'كس امك', 'طيز', 'طيزك', 'زب', 'زبي', 'شرموط', 'شرموطة', 'شرموطه', 'شراميط', 'قحبة', 'قحبه', 'قحاب', 'عرص', 'عرصة', 'معرص',
  'منيوك', 'منيوكة', 'نيك', 'انيك', 'متناك', 'خول', 'لوطي', 'زاني', 'زانية', 'ابن الكلب', 'ابن كلب', 'يلعن', 'يلعن ابوك', 'تفو', 'يا حمار', 'يا كلب',
  'يا حيوان', 'غبي', 'اغبياء', 'حقير', 'حقيرة', 'حرامي', 'حرامية', 'نصاب', 'نصابين',
  'كذاب', 'كذابين', 'عنصري', 'ارهابي', 'ارهابيين', 'مجرم', 'مجرمين', 'سكران'
]) x on conflict do nothing;

/** Lowercase, l33t spellings back to letters, separators inside spelled-out words removed (f.u.c.k, f u c k). */
create function tip_normalize(p_text text) returns text
language sql immutable as $$
  select regexp_replace(
           translate(lower(coalesce(p_text, '')), '013457@$!|ـ', 'oieastasii'),
           '(?<=\m\w)[ .*_\-]+(?=\w\M)', '', 'g')
$$;

/**
 * Why a tip can't be posted, or null when it's fine:
 *   words   a blocked word (tip_terms, username_terms, post_blocked_terms), also with repeated letters squeezed
 *   phone   a phone number
 *   plate   a license plate (the word plate/license/tag with a number after it)
 *   handle  an @username (tips are about places, never people)
 */
create function tip_text_problem(p_text text) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  n text := tip_normalize(p_text);
  squeezed text := regexp_replace(n, '(.)\1+', '\1', 'g');
  bare text := ' ' || regexp_replace(n, '[^[:alnum:]؀-ۿ]+', ' ', 'g') || ' ';
  bare2 text := ' ' || regexp_replace(squeezed, '[^[:alnum:]؀-ۿ]+', ' ', 'g') || ' ';
begin
  if exists (
    select 1 from tip_terms t
    where (t.match = 'anywhere' and (position(t.term in n) > 0 or position(t.term in squeezed) > 0))
       or (t.match = 'word' and (position(' ' || t.term || ' ' in bare) > 0 or position(' ' || t.term || ' ' in bare2) > 0
                                 or position(' ال' || t.term || ' ' in bare) > 0 or position(' و' || t.term || ' ' in bare) > 0))
  ) or exists (
    select 1 from username_terms t, regexp_split_to_table(trim(bare), '\s+') w
    where w <> '' and ((t.match = 'word' and w = t.term)
       or (t.match = 'anywhere' and position(t.term in w) > 0 and not exists (select 1 from username_term_exceptions x where x.word = w)))
  ) or exists (select 1 from post_blocked_terms b where position(b.term in n) > 0) then
    return 'words';
  end if;
  if coalesce(p_text, '') ~ '\d{7,}' or coalesce(p_text, '') ~ '\m\d{3}[\s.\-]+\d{4}\M' then
    return 'phone';
  end if;
  if lower(coalesce(p_text, '')) ~ '(plate|licen[cs]e|\mtag\M|لوحة|نمرة)[^.!?\n]{0,20}\d' then return 'plate'; end if;
  if coalesce(p_text, '') ~ '@[[:alnum:]_]{2,}' then return 'handle'; end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Pulse tips
-- ---------------------------------------------------------------------------
create table tips (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users on delete cascade,
  event_id uuid references events on delete cascade,
  venue_id bigint references venues on delete cascade,
  category text not null check (category in ('parking', 'wait', 'crowd', 'road', 'weather', 'sold_out')),
  crowd_level text check (crowd_level in ('quiet', 'busy', 'packed')),
  body text not null check (length(body) <= 120 and length(regexp_replace(body, '\s', '', 'g')) >= 6),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'hidden', 'removed')),
  hidden_reason text,
  yes_count int not null default 0,
  no_count int not null default 0,
  confirmed_at timestamptz,
  check (event_id is not null or venue_id is not null),
  check (crowd_level is null or category = 'crowd')
);
create index tips_live on tips (expires_at desc) where status = 'active';
create index tips_event on tips (event_id, created_at desc);
create index tips_author on tips (author_id, created_at desc);
alter table tips enable row level security;
create policy "admin all" on tips for all to authenticated using (is_admin()) with check (is_admin());
create trigger tips_banned before insert on tips for each row execute function refuse_banned();

create table tip_votes (
  tip_id uuid not null references tips on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  value text not null check (value in ('yes', 'no')),
  created_at timestamptz not null default now(),
  primary key (tip_id, user_id)
);
alter table tip_votes enable row level security;
create trigger tip_votes_banned before insert or update on tip_votes for each row execute function refuse_banned();

/** End of the event's current (or next, within 6 hours) session; null when it isn't on soon enough for tips. */
create function tip_window_end(p_event uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select s.en from events e,
  lateral (
    select e.starts_at as st, coalesce(e.ends_at, e.starts_at + interval '3 hours') as en where e.sessions is null
    union all
    select (x ->> 'starts_at')::timestamptz, coalesce((x ->> 'ends_at')::timestamptz, (x ->> 'starts_at')::timestamptz + interval '3 hours')
    from jsonb_array_elements(coalesce(e.sessions, '[]')) x where coalesce(x ->> 'status', 'scheduled') <> 'cancelled'
  ) s
  where e.id = p_event and e.status = 'scheduled' and e.review_status = 'published' and not e.hidden and e.removed_at is null
    and now() between s.st - interval '6 hours' and s.en
  order by s.st limit 1
$$;

/** Events you can leave a tip on now (on now, or starting within 6 hours), soonest first. */
create function tip_events(p_limit int default 40) returns setof uuid
language sql stable security definer set search_path = public as $$
  select e.id from events e
  where e.kind = 'event' and e.duplicate_of is null and e.starts_at < now() + interval '6 hours'
    and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now() - interval '1 day'
    and tip_window_end(e.id) is not null
  order by e.starts_at desc
  limit least(p_limit, 80)
$$;

/** A tip shows when it's active, not expired, not voted down, and its author isn't hidden, banned or blocked with me. */
create function tip_visible(t tips) returns boolean
language sql stable security definer set search_path = public as $$
  select t.status = 'active' and t.expires_at > now()
    and not (t.no_count >= 3 or (t.no_count > t.yes_count and t.no_count + t.yes_count >= 3))
    and not exists (select 1 from profiles p where p.id = t.author_id and p.tips_hidden_at is not null)
    and not is_banned(t.author_id)
    and (auth.uid() is null or not blocked_between(auth.uid(), t.author_id))
$$;

/** A tip for the app. Never the author (tips are about places); "New tip" until 3 people confirm. */
create function tip_json(t tips) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id, 'category', t.category, 'crowd_level', t.crowd_level, 'body', t.body,
    'created_at', t.created_at, 'expires_at', t.expires_at,
    'confirmed', t.yes_count >= 3, 'yes', case when t.yes_count >= 3 then t.yes_count end,
    'mine', t.author_id = auth.uid(),
    'my_vote', (select v.value from tip_votes v where v.tip_id = t.id and v.user_id = auth.uid()),
    'event_id', t.event_id,
    'place', coalesce((select e.title from events e where e.id = t.event_id), (select v.name from venues v where v.id = t.venue_id)),
    'venue', coalesce((select v.name from events e join venues v on v.id = e.venue_id where e.id = t.event_id),
                      (select e.location_text from events e where e.id = t.event_id), (select v.name from venues v where v.id = t.venue_id))
  )
$$;

/** Active tips, confirmed first, then newest. For one event, or all of Dearborn. Everyone can read. */
create function pulse(p_event uuid default null, p_limit int default 20) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(tip_json(t) order by (t.yes_count >= 3) desc, t.created_at desc), '[]')
  from (
    select * from tips t
    where tip_visible(t) and (p_event is null or t.event_id = p_event)
    order by (t.yes_count >= 3) desc, t.created_at desc
    limit least(p_limit, 50)
  ) t
$$;

/** How many tips an event has right now (for "All N tips"). */
create function pulse_count(p_event uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from tips t where t.event_id = p_event and tip_visible(t)
$$;

/** Remove expired tips after a day, and tips that use a word added to the list since they were posted. */
create function sweep_tips() returns void
language sql security definer set search_path = public as $$
  delete from tips where expires_at < now() - interval '1 day';
  update tips set status = 'removed', hidden_reason = 'words' where status = 'active' and expires_at > now() and tip_text_problem(body) = 'words';
$$;

/**
 * Post a tip. Errors are codes the app turns into words: tip_words, tip_phone, tip_plate, tip_handle, tip_short,
 * tip_not_live, tip_rate_hour, tip_rate_place, banned.
 */
create function post_tip(p_event uuid, p_category text, p_body text, p_crowd text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  body text := regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g');
  ends timestamptz;
  problem text;
  t tips;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if not exists (select 1 from profiles where id = me and username is not null) then raise exception 'Choose a username first.'; end if;
  if length(regexp_replace(body, '\s', '', 'g')) < 6 or length(body) > 120 then raise exception 'tip_short'; end if;
  problem := tip_text_problem(body);
  if problem is not null then raise exception 'tip_%', problem; end if;
  ends := tip_window_end(p_event);
  if ends is null then raise exception 'tip_not_live'; end if;
  if (select count(*) from tips where author_id = me and created_at > now() - interval '1 hour') >= 6 then raise exception 'tip_rate_hour'; end if;
  if exists (select 1 from tips where author_id = me and event_id = p_event and category = p_category and created_at > now() - interval '15 minutes') then
    raise exception 'tip_rate_place';
  end if;
  perform sweep_tips();
  insert into tips (author_id, event_id, category, crowd_level, body, expires_at)
  values (me, p_event, p_category, case when p_category = 'crowd' then p_crowd end, body, least(now() + interval '3 hours', ends))
  returning * into t;
  return tip_json(t);
end $$;

/** Still true / Not anymore. The same answer again takes the vote back. Not on your own tip. */
create function vote_tip(p_tip uuid, p_value text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  t tips;
  prev text;
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  select * into t from tips where id = p_tip for update;
  if t.id is null or not tip_visible(t) then raise exception 'tip_gone'; end if;
  if t.author_id = me then raise exception 'tip_own'; end if;
  if p_value is not null and p_value not in ('yes', 'no') then raise exception 'unknown vote'; end if;
  select value into prev from tip_votes where tip_id = p_tip and user_id = me;
  if prev is not null then
    delete from tip_votes where tip_id = p_tip and user_id = me;
  end if;
  if p_value is not null and p_value is distinct from prev then
    insert into tip_votes (tip_id, user_id, value) values (p_tip, me, p_value);
  end if;
  update tips set
    yes_count = (select count(*) from tip_votes where tip_id = p_tip and value = 'yes'),
    no_count = (select count(*) from tip_votes where tip_id = p_tip and value = 'no')
  where id = p_tip returning * into t;
  if t.yes_count >= 3 and t.confirmed_at is null then
    update tips set confirmed_at = now() where id = p_tip returning * into t;
  end if;
  return tip_json(t);
end $$;

create function delete_tip(p_tip uuid) returns void
language sql security definer set search_path = public as $$
  delete from tips where id = p_tip and author_id = auth.uid()
$$;

/** Block whoever posted a tip without ever showing who it was. */
create function block_tip_author(p_tip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  select author_id into a from tips where id = p_tip;
  if a is null or a = auth.uid() then raise exception 'not allowed'; end if;
  perform block_user(a);
end $$;

-- ---------------------------------------------------------------------------
-- Guide level: tips this month that 3+ people confirmed. Newcomer 0, Neighborhood Guide 5, Dearborn Insider 10,
-- Local Legend 25. The best month is kept as a lifetime badge.
-- ---------------------------------------------------------------------------
create function my_guide() returns jsonb
language sql stable security definer set search_path = public as $$
  with months as (
    select date_trunc('month', confirmed_at at time zone 'America/Detroit') m, count(*) n
    from tips where author_id = auth.uid() and confirmed_at is not null group by 1
  )
  select jsonb_build_object(
    'this_month', coalesce((select n from months where m = date_trunc('month', now() at time zone 'America/Detroit')), 0),
    'best_month', coalesce((select max(n) from months), 0),
    'tips_live', (select count(*) from tips t where t.author_id = auth.uid() and tip_visible(t))
  )
$$;

-- ---------------------------------------------------------------------------
-- Reports on tips, plans and people. 3 open reports hide the thing until a moderator looks.
-- ---------------------------------------------------------------------------
alter table crew_plans add column hidden_at timestamptz;

create table content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users on delete cascade,
  target_type text not null check (target_type in ('tip', 'plan', 'user')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'false', 'other')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text,
  unique (reporter_id, target_type, target_id)
);
create index content_reports_open on content_reports (target_type, target_id) where resolved_at is null;
alter table content_reports enable row level security;
create policy "admin all" on content_reports for all to authenticated using (is_admin()) with check (is_admin());

create function report_content(p_type text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if p_type = 'plan' and not is_plan_member(p_id) then raise exception 'not allowed'; end if;
  if p_type = 'user' and p_id = auth.uid() then raise exception 'not allowed'; end if;
  insert into content_reports (reporter_id, target_type, target_id, reason) values (auth.uid(), p_type, p_id, p_reason)
  on conflict (reporter_id, target_type, target_id) do update set reason = excluded.reason, created_at = now(), resolved_at = null, resolution = null;
  select count(*) into n from content_reports where target_type = p_type and target_id = p_id and resolved_at is null;
  if n >= 3 then
    if p_type = 'tip' then update tips set status = 'hidden', hidden_reason = 'reports' where id = p_id and status = 'active';
    elsif p_type = 'plan' then update crew_plans set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    else update profiles set tips_hidden_at = coalesce(tips_hidden_at, now()) where id = p_id;
    end if;
  end if;
end $$;

/** Report a tip's author without learning who it is. */
create function report_tip_author(p_tip uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  select author_id into a from tips where id = p_tip;
  if a is null or a = auth.uid() then raise exception 'not allowed'; end if;
  perform report_content('user', a, p_reason);
end $$;

/** Open Circle reports for the admin portal, most reported first. Admins only. */
create function admin_circle_reports() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_admin() then null else coalesce(jsonb_agg(x order by (x ->> 'reports')::int desc, x ->> 'first_at'), '[]') end
  from (
    select jsonb_build_object(
      'type', r.target_type, 'id', r.target_id, 'reports', count(*), 'reasons', jsonb_agg(distinct r.reason), 'first_at', min(r.created_at),
      'text', case r.target_type
        when 'tip' then (select t.body from tips t where t.id = r.target_id)
        when 'plan' then (select p.title from crew_plans p where p.id = r.target_id)
        else (select '@' || username from profiles where id = r.target_id) end,
      'state', case r.target_type
        when 'tip' then (select t.status from tips t where t.id = r.target_id)
        when 'plan' then (select case when p.hidden_at is null then 'active' else 'hidden' end from crew_plans p where p.id = r.target_id)
        else (select case when banned_at is not null then 'banned' when tips_hidden_at is not null then 'hidden' else 'active' end from profiles where id = r.target_id) end,
      'author', case r.target_type
        when 'tip' then (select jsonb_build_object('id', t.author_id, 'username', p.username) from tips t join profiles p on p.id = t.author_id where t.id = r.target_id)
        when 'plan' then (select jsonb_build_object('id', c.owner_id, 'username', p.username) from crew_plans c join profiles p on p.id = c.owner_id where c.id = r.target_id)
        else (select jsonb_build_object('id', id, 'username', username) from profiles where id = r.target_id) end,
      'event', case when r.target_type = 'tip' then (select e.title from tips t join events e on e.id = t.event_id where t.id = r.target_id) end
    ) as x
    from content_reports r where r.resolved_at is null
    group by r.target_type, r.target_id
  ) t
$$;

/** hide: stays hidden (tips are removed); restore: visible again; either way the reports close. Logged. */
create function resolve_circle_report(p_type text, p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_action not in ('hide', 'restore') then raise exception 'unknown action'; end if;
  if p_type = 'tip' then
    update tips set status = case when p_action = 'hide' then 'removed' else 'active' end,
                    hidden_reason = case when p_action = 'hide' then 'moderator' end where id = p_id;
  elsif p_type = 'plan' then
    update crew_plans set hidden_at = case when p_action = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  else
    update profiles set tips_hidden_at = case when p_action = 'hide' then coalesce(tips_hidden_at, now()) end where id = p_id;
  end if;
  update content_reports set resolved_at = now(), resolution = p_action where target_type = p_type and target_id = p_id and resolved_at is null;
  perform audit('circle_' || p_action, p_type, p_id::text, '{}'::jsonb);
end $$;

/** Ban (or unban). A ban signs the person out everywhere, hides their tips and closes reports about them. Logged. */
create function admin_ban_user(p_user uuid, p_on boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_user = auth.uid() then raise exception 'You can’t ban yourself.'; end if;
  update profiles set banned_at = case when p_on then coalesce(banned_at, now()) end,
                      banned_reason = case when p_on then nullif(trim(p_reason), '') end
  where id = p_user;
  -- The account ban the portal already uses: sign-in refuses them until it's lifted.
  update auth.users set banned_until = case when p_on then 'infinity'::timestamptz end where id = p_user;
  if p_on then
    update tips set status = 'removed', hidden_reason = 'banned' where author_id = p_user and status = 'active';
    delete from auth.refresh_tokens where user_id = p_user::text;
    delete from auth.sessions where user_id = p_user;
    update content_reports set resolved_at = now(), resolution = 'ban'
    where resolved_at is null and (
      (target_type = 'user' and target_id = p_user)
      or (target_type = 'tip' and target_id in (select id from tips where author_id = p_user)));
  end if;
  perform audit(case when p_on then 'user_ban' else 'user_unban' end, 'profiles', p_user::text, jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------------------
-- Plans: up to 4 events, quick replies (I'm in / Running late / Can't make it), rename, add an event.
-- ---------------------------------------------------------------------------
alter table plan_members add column reply text check (reply in ('in', 'late', 'out'));
alter table plan_members add column replied_at timestamptz;

create or replace function create_plan(p_title text, p_closes_at timestamptz, p_options jsonb, p_invite uuid[] default '{}') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pid uuid;
  o jsonb;
  f uuid;
  n int := jsonb_array_length(coalesce(p_options, '[]'));
begin
  if me is null then raise exception 'Please sign in again.'; end if;
  if n < 1 or n > 4 then raise exception 'Pick 1 to 4 events.'; end if;
  if text_problem(p_title) or tip_text_problem(p_title) = 'words' then raise exception 'Please keep it friendly. That wording isn’t allowed.'; end if;
  if p_closes_at < now() + interval '15 minutes' or p_closes_at > now() + interval '30 days' then raise exception 'Voting must close between 15 minutes and 30 days from now.'; end if;
  if (select count(*) from crew_plans where owner_id = me and created_at > now() - interval '1 day') >= 20 then raise exception 'Too many plans today. Try again tomorrow.'; end if;
  insert into crew_plans (owner_id, title, closes_at) values (me, trim(p_title), p_closes_at) returning id into pid;
  insert into plan_members (plan_id, user_id, joined_at, reply, replied_at) values (pid, me, now(), 'in', now());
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

create function add_plan_option(p_plan uuid, p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pl crew_plans;
begin
  select * into pl from crew_plans where id = p_plan;
  if not is_plan_member(p_plan) or pl.hidden_at is not null then raise exception 'not allowed'; end if;
  if pl.locked_option_id is not null or pl.closes_at <= now() then raise exception 'Voting is closed.'; end if;
  if (select count(*) from plan_options where plan_id = p_plan) >= 4 then raise exception 'A plan has up to 4 events.'; end if;
  if not exists (select 1 from events where id = p_event and review_status = 'published') then raise exception 'event not found'; end if;
  insert into plan_options (plan_id, event_id) values (p_plan, p_event) on conflict do nothing;
end $$;

create function set_plan_reply(p_plan uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if p_reply is not null and p_reply not in ('in', 'late', 'out') then raise exception 'unknown reply'; end if;
  update plan_members set reply = p_reply, replied_at = now(),
         joined_at = case when p_reply in ('in', 'late') then coalesce(joined_at, now()) else joined_at end
  where plan_id = p_plan and user_id = auth.uid();
end $$;

create function rename_plan(p_plan uuid, p_title text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from crew_plans where id = p_plan and owner_id = auth.uid()) then raise exception 'not allowed'; end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 80 then raise exception 'Give the plan a name.'; end if;
  if text_problem(p_title) or tip_text_problem(p_title) = 'words' then raise exception 'Please keep it friendly. That wording isn’t allowed.'; end if;
  update crew_plans set title = trim(p_title) where id = p_plan;
end $$;

-- The plan, now with replies, and hidden once reported 3 times (until a moderator restores it).
create or replace function plan_detail(p_plan uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl crew_plans;
begin
  if not is_plan_member(p_plan) then return null; end if;
  select * into pl from crew_plans where id = p_plan;
  if pl.hidden_at is not null then return null; end if;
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
                 'reply', m.reply,
                 'status', (select s.status from plan_status s where s.plan_id = p_plan and s.user_id = m.user_id),
                 'status_at', (select s.updated_at from plan_status s where s.plan_id = p_plan and s.user_id = m.user_id),
                 'me', m.user_id = auth.uid())
               order by m.user_id = pl.owner_id desc, m.replied_at nulls last)
               from plan_members m where m.plan_id = p_plan and not blocked_between(auth.uid(), m.user_id)), '[]'),
    'rides', '[]'::jsonb
  );
end $$;

/** My plans, without ones hidden after reports. */
create or replace function my_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'title', p.title, 'closes_at', p.closes_at, 'locked', p.locked_option_id is not null,
    'owner', person_json(p.owner_id), 'joined', m.joined_at is not null,
    'event_ids', (select jsonb_agg(o.event_id) from plan_options o where o.plan_id = p.id),
    'winner_event_id', (select o.event_id from plan_options o where o.id = p.locked_option_id),
    'members', (select count(*) from plan_members x where x.plan_id = p.id and x.joined_at is not null)
  ) order by p.created_at desc), '[]')
  from crew_plans p join plan_members m on m.plan_id = p.id and m.user_id = auth.uid()
  where p.hidden_at is null
$$;

-- ---------------------------------------------------------------------------
-- The Circle tab in one call: my people (with who has plans this weekend), requests, open plans with their
-- votes, the last few things my circle did, and my Guide level.
-- ---------------------------------------------------------------------------
/** This weekend in Dearborn: Friday 00:00 to Sunday 23:59 (or the rest of it, on a Saturday or Sunday). */
create function weekend_window() returns tstzrange
language sql stable as $$
  with d as (select (now() at time zone 'America/Detroit')::date as today, extract(isodow from now() at time zone 'America/Detroit')::int as dow)
  select tstzrange(
    (case when dow >= 5 then today - (dow - 5) else today + (5 - dow) end)::timestamp at time zone 'America/Detroit',
    ((case when dow >= 5 then today - (dow - 5) else today + (5 - dow) end) + 3)::timestamp at time zone 'America/Detroit')
  from d
$$;

create function circle_home() returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (select x as id from my_friend_ids() x),
  w as (select weekend_window() as r),
  busy as (
    select distinct s.user_id as id from saved_events s join f on f.id = s.user_id join events e on e.id = s.event_id, w
    where s.status = 'going' and s.visibility = 'friends' and e.starts_at <@ w.r
      and not (select hide_from_friends_going from profiles where id = s.user_id)
    union
    select distinct m.user_id from plan_members m join f on f.id = m.user_id join crew_plans p on p.id = m.plan_id
      join plan_options o on o.plan_id = p.id join events e on e.id = o.event_id, w
    where m.reply in ('in', 'late') and p.hidden_at is null and coalesce(o.starts_at, e.starts_at) <@ w.r
      and (p.locked_option_id is null or p.locked_option_id = o.id)
  ),
  open_plans as (
    select p.* from crew_plans p join plan_members m on m.plan_id = p.id and m.user_id = auth.uid()
    where p.hidden_at is null and (p.locked_option_id is null and p.closes_at > now()
      or exists (select 1 from plan_options o join events e on e.id = o.event_id where o.id = p.locked_option_id and coalesce(o.starts_at, e.starts_at) > now() - interval '6 hours'))
  ),
  acts as (
    select 'going' as kind, s.user_id as who, s.event_id, null::uuid as ref, s.updated_at as at, null::text as title
    from saved_events s join f on f.id = s.user_id join profiles p on p.id = s.user_id join events e on e.id = s.event_id
    where s.status = 'going' and s.visibility = 'friends' and not p.hide_from_friends_going and s.updated_at > now() - interval '14 days'
      and coalesce(e.ends_at, e.starts_at) > now()
    union all
    select 'saved', s.user_id, s.event_id, null, s.updated_at, null
    from saved_events s join f on f.id = s.user_id join profiles p on p.id = s.user_id join events e on e.id = s.event_id
    where s.status = 'interested' and s.visibility = 'friends' and not p.hide_from_friends_going and s.updated_at > now() - interval '14 days'
      and coalesce(e.ends_at, e.starts_at) > now()
    union all
    select 'plan', cp.owner_id, null, cp.id, cp.created_at, cp.title
    from crew_plans cp join plan_members m on m.plan_id = cp.id and m.user_id = auth.uid()
    where cp.owner_id <> auth.uid() and cp.hidden_at is null and cp.created_at > now() - interval '14 days'
    union all
    select 'tip_confirmed', t.author_id, t.event_id, t.id, t.confirmed_at, null
    from tips t join f on f.id = t.author_id where t.confirmed_at > now() - interval '14 days' and t.status = 'active'
  )
  select jsonb_build_object(
    'size', (select count(*) from f),
    'members', coalesce((select jsonb_agg(person_json(f.id) || jsonb_build_object('weekend', f.id in (select id from busy))
                 order by f.id in (select id from busy) desc, (select username from profiles where id = f.id)) from f), '[]'),
    'going_out', (select count(*) from busy),
    'incoming', coalesce((select jsonb_agg(person_json(requester) order by created_at desc) from friendships
                          where addressee = auth.uid() and status = 'pending' and not blocked_between(requester, addressee)), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', p.id, 'title', p.title, 'closes_at', p.closes_at, 'locked_option_id', p.locked_option_id,
                 'owner', person_json(p.owner_id), 'is_owner', p.owner_id = auth.uid(),
                 'members', (select count(*) from plan_members x where x.plan_id = p.id),
                 'my_reply', (select reply from plan_members x where x.plan_id = p.id and x.user_id = auth.uid()),
                 'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'event_id', o.event_id, 'starts_at', o.starts_at,
                              'votes', (select count(*) from plan_votes v where v.option_id = o.id),
                              'mine', exists (select 1 from plan_votes v where v.option_id = o.id and v.user_id = auth.uid())) order by o.starts_at nulls last, o.id)
                            from plan_options o where o.plan_id = p.id), '[]')
               ) order by p.closes_at) from open_plans p), '[]'),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'person', person_json(a.who), 'event_id', a.event_id, 'ref', a.ref,
                 'at', a.at, 'title', a.title, 'yes', (select yes_count from tips where id = a.ref and a.kind = 'tip_confirmed')) order by a.at desc)
               from (select * from acts where not blocked_between(auth.uid(), who) order by at desc limit 3) a), '[]'),
    'guide', my_guide()
  )
$$;

/** On an event page: friends going, saved, or voting on it in a plan with me, and how many tips it has now. */
create function event_circle(p_event uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (select x as id from my_friend_ids() x),
  going as (
    select s.user_id as id, s.status, s.updated_at from saved_events s join f on f.id = s.user_id join profiles p on p.id = s.user_id
    where s.event_id = p_event and s.visibility = 'friends' and not p.hide_from_friends_going and s.status in ('going', 'interested')
  ),
  voting as (
    select distinct m.user_id as id, p.id as plan_id, p.closes_at from plan_options o join crew_plans p on p.id = o.plan_id
      join plan_members m on m.plan_id = p.id join f on f.id = m.user_id
    where o.event_id = p_event and p.hidden_at is null and p.locked_option_id is null and p.closes_at > now()
      and exists (select 1 from plan_members me where me.plan_id = p.id and me.user_id = auth.uid())
  ),
  ppl as (
    select id, 'going' as ctx, updated_at as at from going where status = 'going'
    union select id, 'saved', updated_at from going where status = 'interested' and id not in (select id from going where status = 'going')
    union select id, 'voting', closes_at from voting where id not in (select id from going)
  ),
  ctx as (select ctx from ppl group by ctx order by count(*) desc, min(case ctx when 'going' then 1 when 'voting' then 2 else 3 end) limit 1)
  select jsonb_build_object(
    'count', (select count(distinct id) from ppl),
    'people', coalesce((select jsonb_agg(person_json(x.id)) from (select id from ppl group by id order by max(at) desc limit 3) x), '[]'),
    'context', (select ctx from ctx),
    'voting_closes', (select min(closes_at) from voting),
    'open_plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title))
                   from crew_plans p join plan_members m on m.plan_id = p.id and m.user_id = auth.uid()
                   where p.hidden_at is null and p.locked_option_id is null and p.closes_at > now()
                     and (select count(*) from plan_options o where o.plan_id = p.id) < 4
                     and not exists (select 1 from plan_options o where o.plan_id = p.id and o.event_id = p_event)), '[]'),
    'in_plan', exists (select 1 from plan_options o join crew_plans p on p.id = o.plan_id join plan_members m on m.plan_id = p.id and m.user_id = auth.uid()
                       where o.event_id = p_event and p.hidden_at is null and (p.locked_option_id is null and p.closes_at > now()))
  )
$$;

-- ---------------------------------------------------------------------------
-- Access: everything through these functions. Pulse is readable signed out; the rest needs an account.
-- ---------------------------------------------------------------------------
revoke all on function is_banned(uuid) from public, anon, authenticated;
revoke all on function refuse_banned() from public, anon, authenticated;
revoke all on function circle_cap() from public, anon, authenticated;
revoke all on function circle_size(uuid) from public, anon, authenticated;
revoke all on function tip_text_problem(text) from public, anon, authenticated;
revoke all on function tip_visible(tips) from public, anon, authenticated;
revoke all on function tip_json(tips) from public, anon, authenticated;
revoke all on function sweep_tips() from public, anon, authenticated;
-- Only applies the rules (drops expired tips, removes ones using a blocked word), so anyone signed in may run it.
grant execute on function sweep_tips() to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'circle_invite_code()', 'circle_invite_info(text)', 'accept_circle_invite(text)', 'tip_events(int)',
    'post_tip(uuid, text, text, text)', 'vote_tip(uuid, text)', 'delete_tip(uuid)', 'block_tip_author(uuid)', 'my_guide()',
    'report_content(text, uuid, text)', 'report_tip_author(uuid, text)', 'admin_circle_reports()', 'resolve_circle_report(text, uuid, text)',
    'admin_ban_user(uuid, boolean, text)', 'add_plan_option(uuid, uuid)', 'set_plan_reply(uuid, text)', 'rename_plan(uuid, text)',
    'circle_home()', 'event_circle(uuid)', 'tip_window_end(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function pulse(uuid, int) from public;
revoke all on function pulse_count(uuid) from public;
grant execute on function pulse(uuid, int) to anon, authenticated;
grant execute on function pulse_count(uuid) to anon, authenticated;
grant execute on function circle_invite_info(text) to anon;
grant execute on function tip_events(int) to anon;

-- Circle posts and Moments are gone: only event-wall posts can be made now (old rows stay for review).
create function refuse_circle_posts() returns trigger
language plpgsql as $$
begin
  if new.scope in ('circle', 'moment') then raise exception 'Circle posts are no longer available.'; end if;
  return new;
end $$;
create trigger posts_no_circle before insert on posts for each row execute function refuse_circle_posts();
