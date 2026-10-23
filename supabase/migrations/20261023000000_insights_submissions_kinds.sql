-- Insights (active users, sign-ups, likes), first/last names, event kinds (Discover vs City tab),
-- and public event submissions that wait for admin approval.

-- ---------------------------------------------------------------------------
-- Profiles: first and last name (derived from the name people enter), last time they used the app
-- ---------------------------------------------------------------------------

alter table profiles
  add column first_name text generated always as (nullif(split_part(trim(display_name), ' ', 1), '')) stored,
  add column last_name text generated always as (nullif(trim(substr(trim(display_name), length(split_part(trim(display_name), ' ', 1)) + 1)), '')) stored,
  add column last_active_at timestamptz;

-- ---------------------------------------------------------------------------
-- App opens: one row per device per day, for daily / weekly / monthly active counts.
-- Anonymous: the app's random per-install id, never linked to an account here.
-- ---------------------------------------------------------------------------

create table app_activity (
  day       date not null,
  device_id text not null,
  primary key (day, device_id)
);
alter table app_activity enable row level security;   -- written by log_app_open(), read by admin_insights()

create or replace function log_app_open(p_device_id text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if p_device_id is null or length(p_device_id) not between 8 and 64 or p_device_id !~ '^[a-z0-9-]+$' then
    raise exception 'invalid device id';
  end if;
  insert into app_activity (day, device_id) values ((now() at time zone 'America/Detroit')::date, p_device_id) on conflict do nothing;
  if auth.uid() is not null then update profiles set last_active_at = now() where id = auth.uid(); end if;
end;
$$;
revoke all on function log_app_open(text) from public;
grant execute on function log_app_open(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Event kinds: Discover shows 'event'; the City tab shows everything from the city calendar.
--   event      something to go to (concerts, festivals, classes, meetings are 'notice'-free events too)
--   notice     city business: closures, hours, trash and leaf pickup, deadlines, taxes, meetings
--   observance days of the year: holidays, remembrance days
-- Set by ingest/src/enrich.ts.
-- ---------------------------------------------------------------------------

alter table events add column kind text not null default 'event' check (kind in ('event', 'notice', 'observance'));
create index events_kind_starts_idx on events (kind, starts_at);

create or replace function trending_events(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns setof events language sql stable set search_path = public as $$
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, trending_score(e) as score
    from events e
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.kind = 'event'
      and e.starts_at < p_to
      and (e.starts_at >= p_from or e.ends_at > p_from)
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
    order by lower(e.title), e.starts_at
  ) x
  order by x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

create or replace function events_for_you(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns setof events language sql stable set search_path = public as $$
  with likes as (
    select e.category_id, count(*) as n
    from saved_events s join events e on e.id = s.event_id
    where s.user_id = auth.uid() and e.category_id is not null
    group by e.category_id
  )
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, l.n, trending_score(e) as score
    from events e
    join likes l on l.category_id = e.category_id
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.kind = 'event'
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
      and e.starts_at >= p_from and e.starts_at < p_to
      and not exists (select 1 from saved_events s where s.event_id = e.id and s.user_id = auth.uid())
    order by lower(e.title), e.starts_at
  ) x
  order by x.n desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

-- ---------------------------------------------------------------------------
-- Event submissions from organizers (website form and in-app form). Nothing is public until an
-- admin approves it in the portal, which then creates the event.
-- ---------------------------------------------------------------------------

create table event_submissions (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitter_name  text not null,
  submitter_email text not null,
  organization    text,
  title           text not null,
  description     text,
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  all_day         boolean not null default false,
  venue_name      text not null,
  address         text,
  category_id     smallint references categories (id),
  price_text      text,
  url             text,
  image_path      text,             -- in the private 'submissions' bucket
  user_id         uuid references auth.users (id) on delete set null,
  via             text not null default 'web' check (via in ('web', 'app')),
  review_note     text,             -- private, for the admin
  event_id        uuid references events (id) on delete set null,
  reviewed_at     timestamptz
);
create index event_submissions_pending_idx on event_submissions (created_at) where status = 'pending';
alter table event_submissions enable row level security;
create policy "admin all" on event_submissions for all to authenticated using (is_admin()) with check (is_admin());
create trigger audit_admin_changes after insert or update or delete on event_submissions for each row execute function audit_row();

-- The only way in for the public: validated, rate-limited, always 'pending'.
create or replace function submit_event(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(trim(p ->> 'submitter_email'));
  v_start timestamptz;
  v_end timestamptz;
  v_id uuid;
  v_url text := nullif(trim(p ->> 'url'), '');
  v_image text := nullif(trim(p ->> 'image_path'), '');
begin
  if coalesce(trim(p ->> 'website'), '') <> '' then raise exception 'rejected'; end if;   -- honeypot field
  if length(trim(coalesce(p ->> 'title', ''))) not between 3 and 140 then raise exception 'Please add a title (3 to 140 characters).'; end if;
  if length(trim(coalesce(p ->> 'submitter_name', ''))) not between 2 and 80 then raise exception 'Please add your name.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'Please add a valid email.'; end if;
  if length(trim(coalesce(p ->> 'venue_name', ''))) not between 2 and 140 then raise exception 'Please add where it is.'; end if;
  if length(coalesce(p ->> 'description', '')) > 4000 or length(coalesce(p ->> 'organization', '')) > 140
     or length(coalesce(p ->> 'address', '')) > 200 or length(coalesce(p ->> 'price_text', '')) > 60 then
    raise exception 'Something is too long.';
  end if;
  if v_url is not null and (v_url !~ '^https?://' or length(v_url) > 500) then raise exception 'The link must start with http:// or https://.'; end if;
  if v_image is not null and v_image !~ '^pending/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$' then raise exception 'invalid image'; end if;
  begin
    v_start := (p ->> 'starts_at')::timestamptz;
    v_end := nullif(p ->> 'ends_at', '')::timestamptz;
  exception when others then raise exception 'Please check the date and time.';
  end;
  if v_start is null or v_start < now() - interval '1 day' or v_start > now() + interval '400 days' then raise exception 'The date must be in the next year.'; end if;
  if v_end is not null and v_end <= v_start then raise exception 'The end must be after the start.'; end if;
  -- Flood control: per email, and overall.
  if (select count(*) from event_submissions where submitter_email = v_email and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You’ve sent several events today. Please try again tomorrow, or email hello@exploredearborn.com.';
  end if;
  if (select count(*) from event_submissions where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We’re getting a lot of submissions right now. Please try again in an hour.';
  end if;

  insert into event_submissions (submitter_name, submitter_email, organization, title, description, starts_at, ends_at, all_day,
    venue_name, address, category_id, price_text, url, image_path, user_id, via)
  values (trim(p ->> 'submitter_name'), v_email, nullif(trim(p ->> 'organization'), ''), trim(p ->> 'title'), nullif(trim(p ->> 'description'), ''),
    v_start, v_end, coalesce((p ->> 'all_day')::boolean, false), trim(p ->> 'venue_name'), nullif(trim(p ->> 'address'), ''),
    (select id from categories where id = nullif(p ->> 'category_id', '')::smallint), nullif(trim(p ->> 'price_text'), ''), v_url, v_image,
    auth.uid(), case when p ->> 'via' = 'app' then 'app' else 'web' end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function submit_event(jsonb) from public;
grant execute on function submit_event(jsonb) to anon, authenticated;

-- Flyers: a private bucket. Anyone may add an image under pending/ (5 MB, images only); only admins read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submissions', 'submissions', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "submit flyer" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'submissions' and name ~ '^pending/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$');
create policy "admin read flyers" on storage.objects for select to authenticated using (bucket_id = 'submissions' and is_admin());
create policy "admin remove flyers" on storage.objects for delete to authenticated using (bucket_id = 'submissions' and is_admin());

-- ---------------------------------------------------------------------------
-- Insights for the admin dashboard
-- ---------------------------------------------------------------------------

create or replace function admin_insights(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v jsonb;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  with days as (select d::date as day from generate_series(p_from, p_to, interval '1 day') d)
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'signups', (select count(*) from auth.users where (created_at at time zone 'America/Detroit')::date between p_from and p_to),
      'active_devices', (select count(distinct device_id) from app_activity where day between p_from and p_to),
      'active_users', (select count(*) from profiles where (last_active_at at time zone 'America/Detroit')::date between p_from and p_to),
      'likes', (select count(*) from event_likes where (created_at at time zone 'America/Detroit')::date between p_from and p_to),
      'saves', (select count(*) from saved_events where (created_at at time zone 'America/Detroit')::date between p_from and p_to),
      'going', (select count(*) from saved_events where status = 'going' and (updated_at at time zone 'America/Detroit')::date between p_from and p_to),
      'submissions', (select count(*) from event_submissions where (created_at at time zone 'America/Detroit')::date between p_from and p_to)
    ),
    'today', jsonb_build_object(
      'active_devices', (select count(*) from app_activity where day = (now() at time zone 'America/Detroit')::date),
      'active_7', (select count(distinct device_id) from app_activity where day > (now() at time zone 'America/Detroit')::date - 7),
      'active_30', (select count(distinct device_id) from app_activity where day > (now() at time zone 'America/Detroit')::date - 30)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'active', (select count(*) from app_activity a where a.day = d.day),
        'signups', (select count(*) from auth.users u where (u.created_at at time zone 'America/Detroit')::date = d.day),
        'likes', (select count(*) from event_likes l where (l.created_at at time zone 'America/Detroit')::date = d.day)
      ) order by d.day) from days d
    ),
    'top_liked', (
      select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select e.id, e.title, e.starts_at, count(l.*) as likes
        from event_likes l join events e on e.id = l.event_id
        where (l.created_at at time zone 'America/Detroit')::date between p_from and p_to
        group by e.id order by count(l.*) desc, e.starts_at limit 10
      ) t
    ),
    'top_saved', (
      select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select e.id, e.title, e.starts_at, count(s.*) as saves, count(s.*) filter (where s.status = 'going') as going
        from saved_events s join events e on e.id = s.event_id
        where (s.created_at at time zone 'America/Detroit')::date between p_from and p_to
        group by e.id order by count(s.*) desc, e.starts_at limit 10
      ) t
    )
  ) into v;
  return v;
end;
$$;
revoke all on function admin_insights(date, date) from public, anon;
grant execute on function admin_insights(date, date) to authenticated;

-- Users list: first/last name and last active.
drop function if exists admin_list_users(text, int, int);
create or replace function admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, first_name text, last_name text, display_name text, show_attendance boolean, created_at timestamptz,
               last_sign_in_at timestamptz, last_active_at timestamptz, banned_until timestamptz, saves bigint, likes bigint, is_admin boolean, total bigint)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query
    with matched as (
      select u.* from auth.users u left join profiles p on p.id = u.id
      where p_search is null or p_search = ''
         or u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%'
    )
    select m.id, m.email::text, p.first_name, p.last_name, p.display_name, p.show_attendance, m.created_at, m.last_sign_in_at, p.last_active_at,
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
