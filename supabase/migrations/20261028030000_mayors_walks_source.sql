-- Mayor Hammoud's neighborhood walks, read from the city's page on every import (ingest/src/sources/city-walks.ts).
-- Each walk is its own listing on the City tab.
alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'rss', 'html', 'manual', 'tribe', 'holidays', 'thf', 'band', 'walks'));

insert into sources (slug, name, kind, url) values
  ('mayors-neighborhood-walks', 'City of Dearborn', 'walks', 'https://dearborn.gov/explore/events/mayors-neighborhood-walks')
on conflict (slug) do nothing;
