-- Corrections found by checking an event's own page (e.g. its dearborn.gov page), held for review.
-- Nothing reaches the app until a person approves it. Approved corrections are re-applied after every
-- import, so the next calendar sync can't overwrite them. Keyed by the source's own id, not our row id,
-- because a re-issued feed event gets a new row.

create table event_corrections (
  id             bigserial primary key,
  source_id      smallint not null references sources (id) on delete cascade,
  external_uid   text not null,
  event_id       uuid references events (id) on delete set null,   -- for display; may go stale
  field          text not null check (field in ('location', 'url', 'image', 'time')),
  current_value  text,                -- what the app shows now, for the reviewer
  proposed_value jsonb not null,      -- location: {name, address}; url: {url}; image: {image_url}; time: {starts_at, ends_at, all_day}
  evidence_url   text,                -- the page the proposal came from
  note           text,                -- why it was proposed ("page says MRH, calendar says Commandant's Quarters")
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at     timestamptz not null default now(),
  reviewed_at    timestamptz
);

-- The same proposal is never queued twice (and a rejected one isn't proposed again).
create unique index event_corrections_once_idx on event_corrections (source_id, external_uid, field, md5(proposed_value::text));
create index event_corrections_pending_idx on event_corrections (status) where status = 'pending';

-- Service role only (ingest scripts and the review tool).
alter table event_corrections enable row level security;
