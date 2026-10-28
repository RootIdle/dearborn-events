-- Mayor Hammoud's neighborhood walks, read from the city's page on every import (ingest/src/sources/city-walks.ts).
-- Each walk is its own listing on the City tab.
insert into sources (slug, name, kind, url) values
  ('mayors-neighborhood-walks', 'City of Dearborn', 'walks', 'https://dearborn.gov/explore/events/mayors-neighborhood-walks')
on conflict (slug) do nothing;
