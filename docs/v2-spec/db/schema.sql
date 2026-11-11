-- Dearborn Pulse: PostgreSQL 16 + PostGIS schema (starting point for migrations)
-- All timestamps are timestamptz; event logic runs in America/Detroit.
-- Bilingual text is jsonb keyed by locale: {"en": "...", "ar": "..."}.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE event_status   AS ENUM ('draft','pending_review','published','declined','cancelled','ended');
CREATE TYPE date_status    AS ENUM ('confirmed','tba');
CREATE TYPE org_role       AS ENUM ('owner','editor','door_staff');
CREATE TYPE platform_role  AS ENUM ('super_admin','city_staff','moderator','attendee');
CREATE TYPE friend_status  AS ENUM ('pending','accepted','blocked');
CREATE TYPE rsvp_state     AS ENUM ('going','interested');
CREATE TYPE rsvp_visibility AS ENUM ('friends','private');
CREATE TYPE checkin_method AS ENUM ('ticket_scan','geofence','manual');
CREATE TYPE post_scope     AS ENUM ('circle','event_wall','moment');
CREATE TYPE moderation_state AS ENUM ('visible','auto_hidden','removed','approved');
CREATE TYPE source_type    AS ENUM ('organizer','admin','city_ics','ticketmaster','eventbrite','file_import');
CREATE TYPE import_status  AS ENUM ('uploaded','parsing','ready','published','failed');
CREATE TYPE season_key     AS ENUM ('spring','summer','fall','winter');

-- Shared columns pattern: id, created_at, updated_at, created_by
CREATE TABLE app_user (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name    text NOT NULL,
  email           citext UNIQUE,
  phone           text UNIQUE,
  platform_role   platform_role NOT NULL DEFAULT 'attendee',
  locale          text NOT NULL DEFAULT 'en' CHECK (locale IN ('en','ar')),
  theme_pref      text NOT NULL DEFAULT 'system' CHECK (theme_pref IN ('light','dark','system')),
  interests       text[] NOT NULL DEFAULT '{}',
  home_neighborhoods text[] NOT NULL DEFAULT '{}',
  location_consent boolean NOT NULL DEFAULT false,
  notif_prefs     jsonb NOT NULL DEFAULT '{}',
  birth_year      int CHECK (birth_year BETWEEN 1900 AND 2100),
  hide_from_friends_going boolean NOT NULL DEFAULT false,
  deleted_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE push_token (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE,
  platform    text NOT NULL CHECK (platform IN ('ios','android')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE asset (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url         text NOT NULL,
  mime        text NOT NULL,
  width       int, height int,
  created_by  uuid REFERENCES app_user(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organization (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text UNIQUE,
  name          jsonb NOT NULL,
  verified      boolean NOT NULL DEFAULT false,
  verified_at   timestamptz,
  logo_asset_id uuid REFERENCES asset(id),
  phone         text,
  website       text,
  eventbrite_connected boolean NOT NULL DEFAULT false,
  created_by    uuid REFERENCES app_user(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE org_member (
  org_id    uuid NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  org_role  org_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE venue (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text UNIQUE,
  parent_id     uuid REFERENCES venue(id),
  name          jsonb NOT NULL,
  address       text,
  city          text,
  geog          geography(Point, 4326),
  parking_text  jsonb,
  accessibility text[] NOT NULL DEFAULT '{}',
  off_map       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX venue_geog_idx ON venue USING gist (geog);

CREATE TABLE source (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type       source_type NOT NULL,
  name       text NOT NULL,
  config     jsonb NOT NULL DEFAULT '{}',
  org_id     uuid REFERENCES organization(id),
  enabled    boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  last_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE event (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key             text UNIQUE,
  title           jsonb NOT NULL,
  description     jsonb NOT NULL DEFAULT '{}',
  category        text NOT NULL,
  timezone        text NOT NULL DEFAULT 'America/Detroit',
  recurrence      jsonb,               -- {"rrule": "...", "dtstart_local": "...", "end_time_local": "..."}
  venue_id        uuid REFERENCES venue(id),
  organization_id uuid REFERENCES organization(id),
  price_text      jsonb NOT NULL DEFAULT '{}',
  price_min       numeric(8,2),
  price_max       numeric(8,2),
  ticket_url      text,
  registration_text jsonb NOT NULL DEFAULT '{}',
  collections     text[] NOT NULL DEFAULT '{}',
  poster_color    text,
  cover_asset_id  uuid REFERENCES asset(id),
  status          event_status NOT NULL DEFAULT 'draft',
  date_status     date_status NOT NULL DEFAULT 'confirmed',
  needs           text[] NOT NULL DEFAULT '{}',
  source_id       uuid REFERENCES source(id),
  source_ref      text,
  duplicate_of    uuid REFERENCES event(id),
  decline_reason  text,
  search_tsv      tsvector,
  created_by      uuid REFERENCES app_user(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_status_idx ON event (status);
CREATE INDEX event_collections_idx ON event USING gin (collections);
CREATE INDEX event_search_idx ON event USING gin (search_tsv);
CREATE UNIQUE INDEX event_source_ref_uq ON event (source_id, source_ref) WHERE source_ref IS NOT NULL;

CREATE TABLE occurrence (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   uuid NOT NULL REFERENCES event(id) ON DELETE CASCADE,
  start_at   timestamptz NOT NULL,
  end_at     timestamptz,
  time_known boolean NOT NULL DEFAULT true,  -- false = date only, show "Details coming soon" for time
  cancelled  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX occurrence_event_idx ON occurrence (event_id);
CREATE INDEX occurrence_start_idx ON occurrence (start_at);

CREATE TABLE friendship (
  user_id    uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  friend_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  status     friend_status NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE TABLE rsvp (
  user_id       uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES occurrence(id) ON DELETE CASCADE,
  state         rsvp_state NOT NULL,
  visibility    rsvp_visibility NOT NULL DEFAULT 'friends',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, occurrence_id)
);
CREATE INDEX rsvp_occurrence_idx ON rsvp (occurrence_id);

CREATE TABLE check_in (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES occurrence(id) ON DELETE CASCADE,
  method        checkin_method NOT NULL,
  at            timestamptz NOT NULL DEFAULT now(),
  geog          geography(Point, 4326),  -- purge after 30 days
  UNIQUE (user_id, occurrence_id)
);

CREATE TABLE vibe_report (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES occurrence(id) ON DELETE CASCADE,
  crowd smallint CHECK (crowd BETWEEN 1 AND 5),
  line  smallint CHECK (line BETWEEN 1 AND 5),
  energy smallint CHECK (energy BETWEEN 1 AND 5),
  at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE crew_plan (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id   uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  title      text NOT NULL,
  closes_at  timestamptz NOT NULL,
  locked_option_id uuid,
  meetup_text text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE plan_option (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       uuid NOT NULL REFERENCES crew_plan(id) ON DELETE CASCADE,
  occurrence_id uuid NOT NULL REFERENCES occurrence(id)
);
ALTER TABLE crew_plan ADD FOREIGN KEY (locked_option_id) REFERENCES plan_option(id);
CREATE TABLE plan_member (
  plan_id uuid NOT NULL REFERENCES crew_plan(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  PRIMARY KEY (plan_id, user_id)
);
CREATE TABLE plan_vote (
  plan_id   uuid NOT NULL REFERENCES crew_plan(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES plan_option(id) ON DELETE CASCADE,
  PRIMARY KEY (plan_id, user_id)
);
CREATE TABLE ride_offer (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id   uuid NOT NULL REFERENCES crew_plan(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  seats     smallint NOT NULL CHECK (seats BETWEEN 1 AND 8)
);
CREATE TABLE ride_seat (
  ride_id  uuid NOT NULL REFERENCES ride_offer(id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  PRIMARY KEY (ride_id, rider_id)
);

CREATE TABLE post (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  scope      post_scope NOT NULL,
  event_id   uuid REFERENCES event(id) ON DELETE CASCADE,
  body       text,
  media_asset_ids uuid[] NOT NULL DEFAULT '{}',
  pinned     boolean NOT NULL DEFAULT false,
  expires_at timestamptz,               -- moments: created_at + 24h
  moderation_state moderation_state NOT NULL DEFAULT 'visible',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE report (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id     uuid NOT NULL REFERENCES post(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, reporter_id)
);

CREATE TABLE stamp (
  code     text PRIMARY KEY,
  name     jsonb NOT NULL,
  rule     jsonb NOT NULL DEFAULT '{}',
  season_or_holiday text,
  limited  boolean NOT NULL DEFAULT false
);
CREATE TABLE user_stamp (
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  stamp_code text NOT NULL REFERENCES stamp(code),
  earned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, stamp_code)
);

CREATE TABLE season (
  key              season_key PRIMARY KEY,
  name             jsonb NOT NULL,
  start_md         char(5) NOT NULL,   -- 'MM-DD'
  end_md           char(5) NOT NULL,
  accent           text NOT NULL,
  accent_text_light text NOT NULL,
  accent_text_dark text NOT NULL,
  stamp_code       text
);

CREATE TABLE holiday_overlay (
  key         text PRIMARY KEY,
  name        jsonb NOT NULL,
  start_date  date NOT NULL,
  end_date    date NOT NULL,
  theme_key   text,                     -- null = collection only, no theme change
  enabled     boolean NOT NULL DEFAULT true,
  estimated   boolean NOT NULL DEFAULT false,
  collection_only boolean NOT NULL DEFAULT false,
  banner      jsonb NOT NULL DEFAULT '{}',
  stamp_code  text,
  sort_order  int NOT NULL DEFAULT 0,
  CHECK (end_date >= start_date)
);

CREATE TABLE theme_override (
  id          int PRIMARY KEY DEFAULT 1 CHECK (id = 1),  -- single row
  season_key  season_key,
  holiday_key text REFERENCES holiday_overlay(key),
  active      boolean NOT NULL DEFAULT false,
  set_by      uuid REFERENCES app_user(id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE import_job (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id   uuid REFERENCES source(id),
  file_asset_id uuid REFERENCES asset(id),
  status      import_status NOT NULL DEFAULT 'uploaded',
  summary     jsonb NOT NULL DEFAULT '{}',  -- counts, skipped past dates
  created_by  uuid REFERENCES app_user(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE import_row (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id       uuid NOT NULL REFERENCES import_job(id) ON DELETE CASCADE,
  raw          jsonb NOT NULL,
  parsed       jsonb,
  confidence   numeric(3,2),
  needs        text[] NOT NULL DEFAULT '{}',
  duplicate_of uuid REFERENCES event(id),
  include      boolean NOT NULL DEFAULT true,
  published_event_id uuid REFERENCES event(id)
);

CREATE TABLE notification (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  type       text NOT NULL,
  cap_group  text NOT NULL CHECK (cap_group IN ('social','utility','promo','exempt')),
  payload    jsonb NOT NULL,
  link       text NOT NULL,
  locale     text NOT NULL,
  pushed     boolean NOT NULL DEFAULT false,  -- false = Activity only (capped or quiet hours)
  sent_at    timestamptz,
  opened_at  timestamptz,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_user_idx ON notification (user_id, created_at DESC);

CREATE TABLE email_message (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  template      text NOT NULL,
  occurrence_id uuid REFERENCES occurrence(id),
  locale        text NOT NULL,
  provider_id   text,
  sent_at       timestamptz,
  opened_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, template, occurrence_id)    -- one reminder per occurrence
);

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  actor_id   uuid REFERENCES app_user(id),
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text NOT NULL,
  before     jsonb,
  after      jsonb,
  at         timestamptz NOT NULL DEFAULT now()
);
