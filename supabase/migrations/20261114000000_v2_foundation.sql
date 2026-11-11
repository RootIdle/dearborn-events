-- Version 2.0 foundation (docs/v2-spec): review before publish, Date TBA events, seasons and holiday themes,
-- bilingual venues and organizers, preferences for onboarding, and file imports.
-- Additive only: the 1.0.x app reads this same database and keeps working.

-- ---------------------------------------------------------------------------
-- 1. Review: nothing new from a feed or an import is public until an admin approves it.
--    Rows already live stay published; the admin source and feeds marked auto_publish skip the queue.
-- ---------------------------------------------------------------------------
alter table events
  add column review_status text not null default 'published'
    check (review_status in ('pending_review', 'published', 'declined')),
  add column decided_at timestamptz,
  add column decided_by uuid references auth.users on delete set null,
  add column decline_reason text check (length(decline_reason) <= 500),
  -- An import that looks like an event already listed: the reviewer decides.
  add column possible_duplicate_of uuid references events on delete set null;
alter table events alter column review_status set default 'pending_review';
create index events_review_idx on events (review_status) where review_status <> 'published';

alter table sources add column auto_publish boolean not null default false;

create function events_review_default() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from sources s where s.id = new.source_id and (s.slug = 'admin' or s.auto_publish)) then
    new.review_status := 'published';
    new.decided_at := coalesce(new.decided_at, now());
  end if;
  return new;
end $$;
create trigger events_review_default before insert on events for each row execute function events_review_default();

drop policy "public read" on events;
create policy "public read" on events for select
  using (review_status = 'published' and (not hidden or duplicate_of is not null));

-- ---------------------------------------------------------------------------
-- 2. Event fields from the v2 data model (magazine import columns map one to one).
-- ---------------------------------------------------------------------------
alter table events
  add column key text unique check (key ~ '^[a-z0-9][a-z0-9-]{1,80}$'),
  add column date_status text not null default 'confirmed' check (date_status in ('confirmed', 'tba')),
  -- What the source did not say ("ticket price", "start time"). Shown as "Details coming soon", never guessed.
  add column needs text[] not null default '{}',
  -- Season and holiday collections (christmas, ramadan, small-business-saturday-2026 ...).
  add column collections text[] not null default '{}',
  add column price_text_ar text,
  add column price_min numeric(8, 2) check (price_min >= 0),
  add column price_max numeric(8, 2) check (price_max >= 0),
  add column registration_text text check (length(registration_text) <= 300),
  add column registration_text_ar text check (length(registration_text_ar) <= 400),
  add column poster_color text check (poster_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column phone text check (length(phone) <= 40),
  -- Date TBA events: the season they usually fall in and the last date the City held them.
  add column typical_season text check (typical_season in ('spring', 'summer', 'fall', 'winter')),
  -- A date or a range as the source gives it ("2026-05-25", "2026-08-07/2026-08-09").
  add column last_known text check (length(last_known) <= 40),
  add column source_note text check (length(source_note) <= 500),
  add constraint events_price_range check (price_max is null or price_min is null or price_max >= price_min);
alter table events alter column starts_at drop not null;
alter table events add constraint events_dates_known check (starts_at is not null or date_status = 'tba');
create index events_collections_idx on events using gin (collections);

insert into categories (slug, name, icon, sort_order)
select 'faith-culture', 'Faith & Culture', 'moon.stars.fill', coalesce(max(sort_order), 0) + 1 from categories
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Venues and organizers: Arabic names, parking, accessibility, places outside Dearborn, verification.
-- ---------------------------------------------------------------------------
alter table venues
  add column key text unique check (key ~ '^[a-z0-9][a-z0-9-]{1,80}$'),
  add column name_ar text,
  -- Rooms inside a building (FCPAC's theater, gym, pool) share the building's map pin.
  add column parent_id bigint references venues on delete set null,
  add column city text,
  add column parking_text text,
  add column parking_text_ar text,
  add column accessibility text[] not null default '{}',
  -- Camp Dearborn and Mystic Creek are in Milford, outside the Dearborn map.
  add column off_map boolean not null default false,
  add column needs text[] not null default '{}',
  add column coords_confirmed boolean not null default false;

alter table organizers
  add column name_ar text,
  add column verified boolean not null default false,
  add column verified_at timestamptz,
  add column phone text check (length(phone) <= 40),
  add column logo_url text check (logo_url is null or logo_url ~ '^https://');

-- ---------------------------------------------------------------------------
-- 4. Seasons and holiday overlays. The server resolves one theme per Dearborn day (active_theme);
--    the app only renders it. Logic mirrors app/src/shared/resolve-theme.ts.
-- ---------------------------------------------------------------------------
create table seasons (
  key text primary key check (key in ('spring', 'summer', 'fall', 'winter')),
  name text not null,
  name_ar text not null,
  start_md text not null check (start_md ~ '^\d\d-\d\d$'),
  end_md text not null check (end_md ~ '^\d\d-\d\d$'),
  accent text not null check (accent ~ '^#[0-9A-Fa-f]{6}$'),
  accent_text_light text not null check (accent_text_light ~ '^#[0-9A-Fa-f]{6}$'),
  accent_text_dark text not null check (accent_text_dark ~ '^#[0-9A-Fa-f]{6}$'),
  stamp_code text,
  -- {"en": {"eyebrow", "title", "headline"}, "ar": {...}}: the Home banner and headline.
  banner jsonb not null default '{}'
);

create table holiday_themes (
  key text primary key check (key ~ '^[a-z0-9]+$'),
  accent text not null check (accent ~ '^#[0-9A-Fa-f]{6}$'),
  accent_text_light text not null check (accent_text_light ~ '^#[0-9A-Fa-f]{6}$'),
  accent_text_dark text not null check (accent_text_dark ~ '^#[0-9A-Fa-f]{6}$'),
  banner jsonb not null default '{}'
);

create table holiday_overlays (
  key text primary key check (key ~ '^[a-z0-9][a-z0-9-]{1,80}$'),
  name text not null,
  name_ar text not null,
  start_date date not null,
  end_date date not null,
  -- null: a collection only (Small Business Saturday), no theme change.
  theme_key text references holiday_themes on update cascade,
  enabled boolean not null default true,
  -- Ramadan and Eid dates are estimates until confirmed.
  estimated boolean not null default false,
  collection_only boolean not null default false,
  sort_order int not null default 0,
  stamp_code text,
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (collection_only or theme_key is not null)
);

create table theme_override (
  id int primary key default 1 check (id = 1),
  season_key text references seasons,
  holiday_key text references holiday_overlays on delete set null,
  active boolean not null default false,
  set_by uuid references auth.users on delete set null,
  updated_at timestamptz not null default now()
);
insert into theme_override (id) values (1);

alter table seasons enable row level security;
alter table holiday_themes enable row level security;
alter table holiday_overlays enable row level security;
alter table theme_override enable row level security;
create policy "public read" on seasons for select using (true);
create policy "public read" on holiday_themes for select using (true);
create policy "public read" on holiday_overlays for select using (true);
create policy "admin all" on seasons for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on holiday_themes for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on holiday_overlays for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on theme_override for all to authenticated using (is_admin()) with check (is_admin());

create trigger audit_seasons after insert or update or delete on seasons for each row execute function audit_row();
create trigger audit_holiday_overlays after insert or update or delete on holiday_overlays for each row execute function audit_row();
create trigger audit_theme_override after insert or update or delete on theme_override for each row execute function audit_row();

/** The Dearborn calendar day for a moment (themes, collections and "today" all use Detroit days). */
create function detroit_today() returns date language sql stable as $$
  select (now() at time zone 'America/Detroit')::date
$$;

/**
 * The one theme for a Dearborn day: an active manual override, else the first enabled holiday whose window holds
 * the date (collection-only rows never theme), else the season. Returns accent colors, banner copy and the
 * collection-only overlays running that day.
 */
create function active_theme(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d date := coalesce(p_date, detroit_today());
  md text := to_char(d, 'MM-DD');
  s seasons;
  o theme_override;
  h holiday_overlays;
  ht holiday_themes;
  src text := 'season';
  cols text[];
begin
  select * into s from seasons
  where case when start_md <= end_md then md between start_md and end_md else md >= start_md or md <= end_md end
  limit 1;
  if s.key is null then raise exception 'No season covers %', d; end if;

  select coalesce(array_agg(key order by sort_order, start_date), '{}') into cols
  from holiday_overlays where enabled and d between start_date and end_date and (collection_only or theme_key is null);

  select * into o from theme_override where id = 1;
  if o.active then
    if o.holiday_key is not null then
      select * into h from holiday_overlays where key = o.holiday_key and theme_key is not null;
      if h.key is not null then src := 'override'; end if;
    end if;
    if h.key is null and o.season_key is not null then
      select * into s from seasons where key = o.season_key;
      src := 'override';
    end if;
  end if;

  if src = 'season' then
    select * into h from holiday_overlays
    where enabled and not collection_only and theme_key is not null and d between start_date and end_date
    order by sort_order, start_date limit 1;
    if h.key is not null then src := 'holiday'; end if;
  end if;

  if h.key is not null then
    select * into ht from holiday_themes where key = h.theme_key;
  end if;

  return jsonb_build_object(
    'date', d,
    'season', s.key,
    'season_name', jsonb_build_object('en', s.name, 'ar', s.name_ar),
    'holiday', h.theme_key,
    'holiday_key', h.key,
    'holiday_name', case when h.key is not null then jsonb_build_object('en', h.name, 'ar', h.name_ar) end,
    'holiday_window', case when h.key is not null then jsonb_build_object('start', h.start_date, 'end', h.end_date, 'estimated', h.estimated) end,
    'source', src,
    'accent', coalesce(ht.accent, s.accent),
    'accent_text_light', coalesce(ht.accent_text_light, s.accent_text_light),
    'accent_text_dark', coalesce(ht.accent_text_dark, s.accent_text_dark),
    'banner', case when ht.key is not null then ht.banner else s.banner end,
    'stamp_code', coalesce(h.stamp_code, s.stamp_code),
    'collection', coalesce(h.theme_key, s.key),
    'collections', to_jsonb(cols)
  );
end $$;
grant execute on function active_theme(date) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Preferences from onboarding and Settings. Event visibility for friends (private RSVPs).
-- ---------------------------------------------------------------------------
alter table profiles
  add column locale text not null default 'en' check (locale in ('en', 'ar')),
  add column theme_pref text not null default 'system' check (theme_pref in ('light', 'dark', 'system')),
  add column interests text[] not null default '{}',
  add column home_neighborhoods text[] not null default '{}',
  add column birth_year int check (birth_year between 1900 and 2100),
  add column location_consent boolean not null default false,
  -- {"<type>": {"push": bool, "email": bool}}; missing keys use the defaults in docs/v2-spec 02 §9.
  add column notif_prefs jsonb not null default '{}',
  -- Leave me off every "friends going" list (my RSVPs stay mine).
  add column hide_from_friends_going boolean not null default false,
  add column onboarded_at timestamptz;

alter table saved_events
  add column visibility text not null default 'friends' check (visibility in ('friends', 'private'));

/** Saves onboarding and Settings choices. Unknown interests and neighborhoods are dropped, not stored. */
create function set_my_preferences(p jsonb) returns void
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
    onboarded_at = case when (p ->> 'onboarded')::boolean then coalesce(onboarded_at, now()) else onboarded_at end
  where id = v_uid;
end $$;
revoke all on function set_my_preferences(jsonb) from public, anon;
grant execute on function set_my_preferences(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. File imports (PDF, CSV, ICS, and the seed files): parsed rows wait in a review table.
-- ---------------------------------------------------------------------------
create table import_jobs (
  id uuid primary key default gen_random_uuid(),
  source_id smallint references sources,
  kind text not null check (kind in ('pdf', 'csv', 'ics', 'seed')),
  title text not null check (length(title) between 1 and 200),
  file_path text,
  status text not null default 'uploaded' check (status in ('uploaded', 'parsing', 'ready', 'published', 'failed')),
  -- Counts, skipped past dates, and errors.
  summary jsonb not null default '{}',
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create table import_rows (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references import_jobs on delete cascade,
  row_no int not null,
  raw jsonb not null,
  parsed jsonb,
  confidence numeric(3, 2) check (confidence between 0 and 1),
  needs text[] not null default '{}',
  duplicate_of uuid references events on delete set null,
  include boolean not null default true,
  skip_reason text,
  published_event_id uuid references events on delete set null,
  unique (job_id, row_no)
);
alter table import_jobs enable row level security;
alter table import_rows enable row level security;
create policy "admin all" on import_jobs for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on import_rows for all to authenticated using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- 7. Review decisions (portal). Approve publishes; decline keeps the row, hidden, with the reason.
-- ---------------------------------------------------------------------------
create function review_events(p_ids uuid[], p_decision text, p_reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_decision not in ('publish', 'decline', 'unpublish') then raise exception 'unknown decision'; end if;
  if p_decision = 'decline' and length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Please give a reason.'; end if;
  update events set
    review_status = case p_decision when 'publish' then 'published' when 'decline' then 'declined' else 'pending_review' end,
    decline_reason = case when p_decision = 'decline' then trim(p_reason) end,
    decided_at = now(),
    decided_by = auth.uid()
  where id = any (p_ids);
  get diagnostics n = row_count;
  perform audit('review_' || p_decision, 'events', array_to_string(p_ids, ','), jsonb_build_object('count', n, 'reason', p_reason));
  return n;
end $$;
revoke all on function review_events(uuid[], text, text) from public, anon;
grant execute on function review_events(uuid[], text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Functions that read events as their owner must apply the same review gate as the policy.
-- ---------------------------------------------------------------------------
create or replace function public.live_promotions()
 returns table(promotion_id uuid, kind text, event_id uuid)
 language sql stable security definer set search_path to 'public'
as $function$
  select p.id, p.kind, p.event_id
  from promotions p
  join events e on e.id = p.event_id
  where p.status = 'approved'
    and p.payment_status in ('paid', 'captured', 'comped')
    and (now() at time zone 'America/Detroit')::date between p.starts_on and p.ends_on
    and e.status = 'scheduled' and e.review_status = 'published' and not e.hidden and e.duplicate_of is null and not e.sold_out
    and coalesce(e.ends_at, e.starts_at) > now()
  order by p.starts_on, p.created_at;
$function$;

create or replace function public.upcoming_city_alerts()
 returns table(id uuid, title text, title_ar text, priority text, starts_at timestamp with time zone, all_day boolean)
 language sql stable security definer set search_path to 'public'
as $function$
  select a.id, a.title, e.title_ar, a.priority, e.starts_at, e.all_day
  from alerts a
  join events e on e.id = a.event_id
  where a.reviewed_at is not null
    and a.expires_at > now()
    and e.starts_at > now() - interval '1 day'
    and e.starts_at < now() + interval '35 days'
    and e.status = 'scheduled'
    and e.review_status = 'published'
    and e.removed_at is null
  order by e.starts_at;
$function$;

CREATE OR REPLACE FUNCTION public.events_for_you(p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer DEFAULT 10, p_device_id text DEFAULT NULL::text)
 RETURNS SETOF events
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      and e.review_status = 'published'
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
$function$;
