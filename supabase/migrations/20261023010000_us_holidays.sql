-- U.S. holidays as their own source (dates computed by ingest/src/sources/holidays.ts), so major holidays
-- show in Discover even though the city calendar only lists the closures around them.

alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'rss', 'html', 'manual', 'tribe', 'holidays'));

insert into sources (slug, name, kind) values ('us-holidays', 'U.S. holidays', 'holidays') on conflict (slug) do nothing;
