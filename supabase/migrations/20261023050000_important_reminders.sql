-- Reminders pinned at the front of Happening soon (set by ingest/src/enrich.ts): first days of the seasons,
-- clock changes, election day, the first day of early voting, and public school closures.
alter table events add column if not exists important boolean not null default false;
create index if not exists events_important_idx on events (starts_at) where important;
