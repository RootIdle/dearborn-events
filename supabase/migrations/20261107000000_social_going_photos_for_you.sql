-- Who's going gets social: profile photos, hearts on the people going, report and block (App Store 1.2),
-- and a smarter For you that learns from what each person hearts, saves and goes to.

-- ---------------------------------------------------------------------------
-- Profiles: people edit only their name, visibility and newsletter. The photo goes through set_my_avatar,
-- so it can only ever point at their own upload (or the Google photo saved at sign-up).
-- ---------------------------------------------------------------------------
revoke update on profiles from anon, authenticated;
grant update (display_name, show_attendance, newsletter) on profiles to authenticated;

-- Profile photos: public to read (they show on events), one folder per account, JPEG only, 2 MB max.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];

drop policy if exists "avatar upload" on storage.objects;
create policy "avatar upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.jpg$'));
drop policy if exists "avatar own read" on storage.objects;
create policy "avatar own read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));
drop policy if exists "avatar own delete" on storage.objects;
create policy "avatar own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));

-- Sets (or clears, with null) the signed-in person's photo: their own upload, already in the bucket.
create or replace function set_my_avatar(p_url text)
returns void language plpgsql volatile security definer set search_path = public, storage as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then raise exception 'sign in first'; end if;
  if p_url is not null then
    v_name := substring(p_url from '/storage/v1/object/public/avatars/(.+)$');
    if p_url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatars/'
       or v_name is null
       or v_name !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.jpg$')
       or not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = v_name) then
      raise exception 'invalid photo';
    end if;
  end if;
  update profiles set avatar_url = p_url where id = v_uid;
end;
$$;
revoke all on function set_my_avatar(text) from public, anon;
grant execute on function set_my_avatar(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Hearts, reports and blocks between people going to the same event.
-- People are never exposed by account id: each attendee row carries a per-event token instead.
-- ---------------------------------------------------------------------------
create table if not exists attendee_hearts (
  event_id   uuid not null references events (id) on delete cascade,
  from_user  uuid not null references auth.users (id) on delete cascade,
  to_user    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, from_user, to_user),
  check (from_user <> to_user)
);
create index if not exists attendee_hearts_to_idx on attendee_hearts (event_id, to_user);
alter table attendee_hearts enable row level security;

create table if not exists user_blocks (
  blocker    uuid not null references auth.users (id) on delete cascade,
  blocked    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table user_blocks enable row level security;

create table if not exists user_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter    uuid not null references auth.users (id) on delete cascade,
  reported    uuid not null references auth.users (id) on delete cascade,
  event_id    uuid references events (id) on delete set null,
  reason      text not null check (reason in ('photo', 'name', 'spam', 'other')),
  -- What the report was about, kept even if they change it, so the portal can judge it.
  name_seen   text,
  photo_seen  text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolution  text,
  unique (reporter, reported)
);
alter table user_reports enable row level security;
drop policy if exists "admin all" on user_reports;
create policy "admin all" on user_reports for all to authenticated using (is_admin()) with check (is_admin());

/** The per-event token for an attendee (stable within an event, unlinkable across events). */
create or replace function attendee_token(p_event_id uuid, p_user uuid)
returns text language sql immutable set search_path = public as $$
  select md5('ed-going:' || p_event_id::text || ':' || p_user::text);
$$;

/** Which account a token on this event's Going list stands for. */
create or replace function attendee_user(p_event_id uuid, p_person text)
returns uuid language sql stable security definer set search_path = public as $$
  select s.user_id from saved_events s
  where s.event_id = p_event_id and s.status = 'going' and attendee_token(p_event_id, s.user_id) = p_person
  limit 1;
$$;
revoke all on function attendee_user(uuid, text) from public, anon, authenticated;

-- The Going list: also each person's token and hearts, and never anyone you blocked (or who blocked you).
drop function if exists event_attendees(uuid, int);
create function event_attendees(p_event_id uuid, p_limit int default 50)
returns table (name text, avatar_url text, is_me boolean, person text, hearts int, hearted boolean)
language sql stable security definer set search_path = public as $$
  select
    case
      when position(' ' in trim(p.display_name)) > 0
        then split_part(trim(p.display_name), ' ', 1) || ' ' ||
             upper(left(regexp_replace(trim(p.display_name), '^.*\s', ''), 1)) || '.'
      else trim(p.display_name)
    end as name,
    p.avatar_url,
    coalesce(s.user_id = auth.uid(), false) as is_me,
    attendee_token(p_event_id, s.user_id) as person,
    (select count(*)::int from attendee_hearts h where h.event_id = p_event_id and h.to_user = s.user_id) as hearts,
    coalesce(exists (select 1 from attendee_hearts h where h.event_id = p_event_id and h.to_user = s.user_id and h.from_user = auth.uid()), false) as hearted
  from saved_events s
  join profiles p on p.id = s.user_id
  where s.event_id = p_event_id
    and s.status = 'going'
    and p.display_name is not null
    and (p.show_attendance or s.user_id = auth.uid())
    and not exists (
      select 1 from user_blocks b
      where (b.blocker = auth.uid() and b.blocked = s.user_id) or (b.blocker = s.user_id and b.blocked = auth.uid())
    )
  order by (s.user_id = auth.uid()) desc, s.updated_at desc
  limit least(p_limit, 100);
$$;
grant execute on function event_attendees(uuid, int) to anon, authenticated;

-- Returns true when the heart is now on, false when it was taken back.
create or replace function toggle_attendee_heart(p_event_id uuid, p_person text)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_to uuid := attendee_user(p_event_id, p_person);
begin
  if v_me is null then raise exception 'sign in first'; end if;
  if v_to is null or v_to = v_me then raise exception 'not on the list'; end if;
  if exists (select 1 from user_blocks where (blocker = v_me and blocked = v_to) or (blocker = v_to and blocked = v_me)) then
    raise exception 'not on the list';
  end if;
  delete from attendee_hearts where event_id = p_event_id and from_user = v_me and to_user = v_to;
  if found then return false; end if;
  insert into attendee_hearts (event_id, from_user, to_user) values (p_event_id, v_me, v_to);
  return true;
end;
$$;
revoke all on function toggle_attendee_heart(uuid, text) from public, anon;
grant execute on function toggle_attendee_heart(uuid, text) to authenticated;

create or replace function block_attendee(p_event_id uuid, p_person text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_them uuid := attendee_user(p_event_id, p_person);
begin
  if v_me is null then raise exception 'sign in first'; end if;
  if v_them is null or v_them = v_me then raise exception 'not on the list'; end if;
  insert into user_blocks (blocker, blocked) values (v_me, v_them) on conflict do nothing;
  -- Hearts either way go too.
  delete from attendee_hearts where (from_user = v_me and to_user = v_them) or (from_user = v_them and to_user = v_me);
end;
$$;
revoke all on function block_attendee(uuid, text) from public, anon;
grant execute on function block_attendee(uuid, text) to authenticated;

-- Reports go to the portal. When two different people report someone's photo, it comes down right away,
-- without waiting for the portal; the person can upload a new one.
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
  values (v_me, v_them, p_event_id, p_reason, v_prof.display_name, v_prof.avatar_url)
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
revoke all on function report_attendee(uuid, text, text) from public, anon;
grant execute on function report_attendee(uuid, text, text) to authenticated;

-- Portal: act on a report. 'photo' removes the photo, 'hide' takes them off every Going list, 'dismiss' closes it.
create or replace function resolve_user_report(p_report uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_them uuid;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  select reported into v_them from user_reports where id = p_report;
  if v_them is null then raise exception 'no such report'; end if;
  if p_action = 'photo' then
    update profiles set avatar_url = null where id = v_them;
  elsif p_action = 'hide' then
    update profiles set show_attendance = false, avatar_url = null where id = v_them;
  elsif p_action <> 'dismiss' then
    raise exception 'unknown action';
  end if;
  -- One decision closes every open report about them.
  update user_reports set resolved_at = now(), resolution = p_action where reported = v_them and resolved_at is null;
end;
$$;
revoke all on function resolve_user_report(uuid, text) from public, anon;
grant execute on function resolve_user_report(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- For you: learns from each person's own activity.
--   1. A taste profile: every heart (1.5), Interested (2) and Going (3) counts toward that event's category,
--      host and venue, fading with age (half weight after about six weeks).
--   2. People like you: events hearted, saved or attended by others who liked the same events as you,
--      weighted down for events everyone likes (so it finds the niche ones too).
--   3. A little popularity, so ties go to what's lively.
-- Guests get it too, from the hearts on their device. Events they already hearted, saved or went to are left out.
-- ---------------------------------------------------------------------------
drop function if exists events_for_you(timestamptz, timestamptz, int);
create or replace function events_for_you(p_from timestamptz, p_to timestamptz, p_limit int default 10, p_device_id text default null)
returns setof events language sql stable security definer set search_path = public as $$
  with me as (
    select
      auth.uid() as uid,
      case when auth.uid() is not null then 'u:' || auth.uid()
           when p_device_id ~ '^[a-z0-9-]{8,64}$' then 'd:' || p_device_id end as liker
  ),
  -- Everything this person did, as (event, weight, when).
  mine as (
    select l.event_id, 1.5::numeric as w, l.created_at as at
    from event_likes l, me where l.liker = me.liker or (me.uid is not null and l.liker = 'd:' || coalesce(p_device_id, '-'))
    union all
    select s.event_id, case when s.status = 'going' then 3 else 2 end, coalesce(s.updated_at, s.created_at)
    from saved_events s, me where me.uid is not null and s.user_id = me.uid
  ),
  signals as (
    select e.id, e.category_id, e.organizer_id, e.venue_id,
           sum(m.w * exp(-greatest(extract(epoch from now() - m.at), 0) / 86400.0 / 60)) as w
    from mine m join events e on e.id = m.event_id
    group by e.id
  ),
  taste_cat as (select category_id as k, sum(w) as w from signals where category_id is not null group by 1),
  taste_org as (select organizer_id as k, sum(w) as w from signals where organizer_id is not null group by 1),
  taste_ven as (select venue_id as k, sum(w) as w from signals where venue_id is not null group by 1),
  -- Every person's activity, keyed the same way as likes ('u:' accounts, 'd:' devices).
  everyone as (
    select liker as who, event_id from event_likes
    union
    select 'u:' || user_id, event_id from saved_events
  ),
  neighbors as (
    select x.who, count(*) as shared
    from everyone x join signals s on s.id = x.event_id, me
    where x.who is distinct from me.liker and x.who is distinct from ('u:' || me.uid::text)
      and x.who is distinct from ('d:' || coalesce(p_device_id, '-'))
    group by x.who
  ),
  popularity as (select event_id, count(*) as n from everyone group by event_id),
  collab as (
    select x.event_id, sum(nb.shared) / sqrt(max(p.n)) as w
    from everyone x join neighbors nb on nb.who = x.who join popularity p on p.event_id = x.event_id
    group by x.event_id
  ),
  scored as (
    select distinct on (lower(e.title)) e as ev,
      coalesce(tc.w, 0) * 1.0 + coalesce(tor.w, 0) * 2.0 + coalesce(tv.w, 0) * 1.2 + coalesce(cb.w, 0) * 1.5
        + 0.15 * ln(1 + greatest(trending_score(e), 0)) as score,
      coalesce(tc.w, 0) + coalesce(tor.w, 0) + coalesce(tv.w, 0) + coalesce(cb.w, 0) as personal
    from events e
    left join categories c on c.id = e.category_id
    left join taste_cat tc on tc.k = e.category_id
    left join taste_org tor on tor.k = e.organizer_id
    left join taste_ven tv on tv.k = e.venue_id
    left join collab cb on cb.event_id = e.id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.kind = 'event'
      and not e.sold_out
      and e.removed_at is null
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
      and e.starts_at >= p_from and e.starts_at < p_to
      and not exists (select 1 from signals s where s.id = e.id)
    order by lower(e.title), e.starts_at
  )
  select (ev).* from scored
  where personal > 0
  order by score desc, ((ev).image_url is not null) desc, (ev).starts_at
  limit least(p_limit, 50);
$$;
grant execute on function events_for_you(timestamptz, timestamptz, int, text) to anon, authenticated;
