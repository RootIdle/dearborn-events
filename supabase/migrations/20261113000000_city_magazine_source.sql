-- Events from the city's printed magazine ("Discover Dearborn") that its online calendar doesn't list.
-- The list itself lives in ingest/src/sources/magazine.ts.
alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'rss', 'html', 'manual', 'tribe', 'holidays', 'thf', 'band', 'walks', 'list'));
insert into sources (slug, name, kind, url) values
  ('dearborn-magazine', 'Discover Dearborn (City of Dearborn magazine)', 'list', 'https://dearborn.gov')
on conflict (slug) do nothing;
