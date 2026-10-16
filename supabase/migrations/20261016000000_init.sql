-- Core schema: events, venues, categories, sources, alerts, featured placements.
-- Public (anon) can read published content; all writes go through the service role
-- (ingestion scripts, admin dashboard), except sponsor impression/tap logging.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Reference tables
-- ---------------------------------------------------------------------------

create table categories (
  id         smallserial primary key,
  slug       text not null unique,
  name       text not null,
  icon       text,                -- SF Symbol name used by the app
  sort_order smallint not null default 100
);

create table sources (
  id             smallserial primary key,
  slug           text not null unique,
  name           text not null,
  kind           text not null check (kind in ('ical', 'rss', 'html', 'manual')),
  url            text,
  active         boolean not null default true,
  last_run_at    timestamptz,
  last_status    text,
  last_count     integer
);

create table venues (
  id         bigserial primary key,
  name       text not null,
  address    text,
  lat        double precision,
  lng        double precision,
  -- normalized "name|address" so the same place from different sources merges
  match_key  text not null unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

create table events (
  id            uuid primary key default gen_random_uuid(),
  source_id     smallint not null references sources (id),
  external_uid  text not null,     -- source's own id (iCal UID + occurrence date for recurrences)
  title         text not null,
  description   text,
  starts_at     timestamptz not null,
  ends_at       timestamptz,
  all_day       boolean not null default false,
  venue_id      bigint references venues (id),
  location_text text,             -- raw location string from the source
  category_id   smallint references categories (id),
  image_url     text,
  url           text,
  status        text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  -- normalized title + local date + venue; collapses the same event from multiple sources
  dedupe_hash   text not null,
  seen_at       timestamptz not null default now(), -- last ingest run that saw it; stale future rows get pruned
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (source_id, external_uid)
);

create unique index events_dedupe_hash_key on events (dedupe_hash);
create index events_starts_at_idx on events (starts_at);
create index events_category_starts_idx on events (category_id, starts_at);

-- ---------------------------------------------------------------------------
-- Alerts: important city info (closures, siren tests, snow emergencies, ...)
-- ---------------------------------------------------------------------------

create table alerts (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text,
  priority    text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  starts_at   timestamptz not null default now(),
  expires_at  timestamptz not null,
  url         text,
  event_id    uuid references events (id) on delete cascade, -- set when derived from a calendar event
  source_id   smallint references sources (id),
  push_sent_at timestamptz,
  created_at  timestamptz not null default now()
);

alter table alerts add constraint alerts_event_id_key unique (event_id); -- nulls stay distinct (manual alerts)
create index alerts_window_idx on alerts (starts_at, expires_at);

-- ---------------------------------------------------------------------------
-- Featured businesses (paid placements)
-- ---------------------------------------------------------------------------

create table businesses (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  tagline       text,
  description   text,
  logo_url      text,
  image_url     text,
  website       text,
  phone         text,
  address       text,
  category      text,             -- e.g. restaurant, salon; used for category exclusivity
  contact_email text,
  created_at    timestamptz not null default now()
);

create table featured_placements (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references businesses (id),
  slot              text not null check (slot in ('day', 'week')),
  starts_on         date not null,
  ends_on           date not null,
  status            text not null default 'pending' check (status in ('pending', 'active', 'cancelled')),
  headline          text,             -- optional override of business tagline
  cta_label         text,
  cta_url           text,
  price_cents       integer,
  stripe_session_id text unique,
  created_at        timestamptz not null default now(),
  check (ends_on >= starts_on),
  -- Scarcity: only one live placement per slot at any time.
  exclude using gist (slot with =, daterange(starts_on, ends_on, '[]') with &&)
    where (status <> 'cancelled')
);

-- Raw impression/tap log; rolled up for sponsor reports.
create table placement_events (
  id            bigserial primary key,
  placement_id  uuid not null references featured_placements (id) on delete cascade,
  kind          text not null check (kind in ('impression', 'tap', 'call', 'directions', 'website')),
  device_id     text,               -- anonymous per-install id, for unique counts
  created_at    timestamptz not null default now()
);

create index placement_events_placement_idx on placement_events (placement_id, kind, created_at);

-- ---------------------------------------------------------------------------
-- Push notification tokens
-- ---------------------------------------------------------------------------

create table push_tokens (
  token       text primary key,
  platform    text not null check (platform in ('ios', 'android')),
  created_at  timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Read-side views for the app
-- ---------------------------------------------------------------------------

-- Placements live today (America/Detroit), with business details.
create view current_featured with (security_invoker = true) as
select
  p.id as placement_id,
  p.slot,
  p.starts_on,
  p.ends_on,
  coalesce(p.headline, b.tagline) as headline,
  p.cta_label,
  coalesce(p.cta_url, b.website) as cta_url,
  b.id as business_id,
  b.name,
  b.description,
  b.logo_url,
  b.image_url,
  b.website,
  b.phone,
  b.address,
  b.category
from featured_placements p
join businesses b on b.id = p.business_id
where p.status = 'active'
  and (now() at time zone 'America/Detroit')::date between p.starts_on and p.ends_on;

create view active_alerts with (security_invoker = true) as
select * from alerts
where now() between starts_at and expires_at;

-- Per-placement totals for sponsor reports.
create view placement_stats as
select
  p.id as placement_id,
  b.name as business,
  p.slot,
  p.starts_on,
  p.ends_on,
  count(*) filter (where e.kind = 'impression') as impressions,
  count(distinct e.device_id) filter (where e.kind = 'impression') as unique_viewers,
  count(*) filter (where e.kind <> 'impression') as taps
from featured_placements p
join businesses b on b.id = p.business_id
left join placement_events e on e.placement_id = p.id
group by p.id, b.name;

-- placement_stats is admin-only (no security_invoker; not granted to anon).
revoke all on placement_stats from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table categories          enable row level security;
alter table sources             enable row level security;
alter table venues              enable row level security;
alter table events              enable row level security;
alter table alerts              enable row level security;
alter table businesses          enable row level security;
alter table featured_placements enable row level security;
alter table placement_events    enable row level security;
alter table push_tokens         enable row level security;

create policy "public read" on categories for select using (true);
create policy "public read" on venues     for select using (true);
create policy "public read" on events     for select using (true);
create policy "public read" on alerts     for select using (now() between starts_at and expires_at);
create policy "public read" on businesses for select using (true);
create policy "public read active" on featured_placements for select using (status = 'active');

-- The app logs impressions/taps directly; it can only insert, never read.
create policy "app logs placement events" on placement_events
  for insert to anon, authenticated with check (true);

-- Push tokens are registered through the register_push_token() function below.

create function register_push_token(p_token text, p_platform text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into push_tokens (token, platform) values (p_token, p_platform)
  on conflict (token) do update set last_seen_at = now();
$$;

revoke all on function register_push_token(text, text) from public;
grant execute on function register_push_token(text, text) to anon, authenticated;
