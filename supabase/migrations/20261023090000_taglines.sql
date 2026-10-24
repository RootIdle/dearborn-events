-- The one line under an event on Discover: a phrase taken word for word from the event's own description
-- (ingest/src/lib/tagline.ts), or nothing. Replaces the generic category lines and catalog "why" lines.
alter table events add column if not exists tagline text check (length(tagline) <= 60);
alter table events add column if not exists tagline_ar text check (length(tagline_ar) <= 90);
