-- Signed-in users can save events; Instagram posts become draft events awaiting approval.

-- ---------------------------------------------------------------------------
-- Richer event fields (Eventbrite/Meetup-style cards)
-- ---------------------------------------------------------------------------

alter table events
  add column organizer_name  text,
  add column price_text      text,      -- "Free", "$10", "$15–25"
  add column is_free         boolean,
  add column source_post_url text;      -- e.g. the Instagram post an event came from

-- ---------------------------------------------------------------------------
-- Profiles + saved events
-- ---------------------------------------------------------------------------

create table profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url   text,
  created_at   timestamptz not null default now()
);

alter table profiles enable row level security;
create policy "own profile read"   on profiles for select to authenticated using (id = auth.uid());
create policy "own profile update" on profiles for update to authenticated using (id = auth.uid());

-- Create a profile row for every new sign-up (email, Apple, Google).
create function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

create table saved_events (
  user_id    uuid not null references auth.users (id) on delete cascade,
  event_id   uuid not null references events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index saved_events_event_idx on saved_events (event_id);

alter table saved_events enable row level security;
create policy "own saves read"   on saved_events for select to authenticated using (user_id = auth.uid());
create policy "own saves insert" on saved_events for insert to authenticated with check (user_id = auth.uid());
create policy "own saves delete" on saved_events for delete to authenticated using (user_id = auth.uid());

-- Public "N interested" counts without exposing who saved what.
create view event_interest as
select event_id, count(*)::int as interested
from saved_events
group by event_id;

grant select on event_interest to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Instagram ingestion
-- ---------------------------------------------------------------------------

insert into sources (slug, name, kind) values ('instagram', 'Instagram', 'manual')
on conflict (slug) do nothing;

create table instagram_accounts (
  id              bigserial primary key,
  username        text not null unique,   -- without "@"
  display_name    text,
  default_venue   text,                   -- used when a post doesn't name a location
  active          boolean not null default true,
  last_checked_at timestamptz,
  last_status     text,
  created_at      timestamptz not null default now()
);

-- Every post we've looked at, so each one is sent to Claude only once.
create table event_candidates (
  id              uuid primary key default gen_random_uuid(),
  account_id      bigint not null references instagram_accounts (id) on delete cascade,
  media_id        text not null unique,
  permalink       text,
  caption         text,
  image_url       text,                   -- copied into Storage; Instagram CDN links expire
  posted_at       timestamptz,
  extracted       jsonb,                  -- Claude's structured read of the post
  status          text not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected', 'not_event')),
  event_id        uuid references events (id) on delete set null,
  review_note     text,
  created_at      timestamptz not null default now(),
  reviewed_at     timestamptz
);

create index event_candidates_status_idx on event_candidates (status, created_at desc);

alter table instagram_accounts enable row level security;  -- service role only
alter table event_candidates   enable row level security;  -- service role only

-- Approving a candidate (status -> 'approved' in Studio or the review script) publishes it.
create function publish_event_candidate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  x jsonb := new.extracted;
  v_source smallint;
  v_category smallint;
  v_event uuid;
  v_starts timestamptz;
begin
  if new.status <> 'approved' or old.status = 'approved' or new.event_id is not null then
    return new;
  end if;
  if x is null or x ->> 'starts_at' is null then
    raise exception 'Candidate % has no extracted start time; edit extracted.starts_at first', new.id;
  end if;

  v_starts := (x ->> 'starts_at')::timestamptz;
  select id into v_source from sources where slug = 'instagram';
  select id into v_category from categories where slug = coalesce(x ->> 'category', 'community');

  insert into events (
    source_id, external_uid, title, description, starts_at, ends_at, all_day,
    location_text, category_id, image_url, url, organizer_name, price_text, is_free,
    source_post_url, dedupe_hash
  ) values (
    v_source, new.media_id, x ->> 'title', x ->> 'description', v_starts,
    nullif(x ->> 'ends_at', '')::timestamptz, coalesce((x ->> 'all_day')::boolean, false),
    x ->> 'location', v_category, new.image_url, new.permalink, x ->> 'organizer',
    x ->> 'price_text', (x ->> 'is_free')::boolean, new.permalink,
    coalesce(x ->> 'dedupe_hash', md5(new.media_id))
  )
  on conflict (source_id, external_uid) do update set
    title = excluded.title, description = excluded.description, starts_at = excluded.starts_at,
    ends_at = excluded.ends_at, location_text = excluded.location_text, image_url = excluded.image_url
  returning id into v_event;

  new.event_id := v_event;
  new.reviewed_at := now();
  return new;
end;
$$;

create trigger on_candidate_approved
  before update of status on event_candidates
  for each row execute function publish_event_candidate();

-- Public bucket for event images (Instagram flyers copied here).
insert into storage.buckets (id, name, public) values ('event-images', 'event-images', true)
on conflict (id) do nothing;
