-- The Henry Ford (Henry Ford Museum, Greenfield Village), imported by ingest/src/sources/thf.ts from the
-- site's event search. Events now carry a ticket link: the page where tickets or registration are sold.

alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'rss', 'html', 'manual', 'tribe', 'holidays', 'thf'));

insert into sources (slug, name, kind, url)
values ('the-henry-ford', 'The Henry Ford', 'thf', 'https://www.thehenryford.org/visit/things-to-do/calendar')
on conflict (slug) do nothing;

alter table events add column if not exists ticket_url text check (ticket_url is null or ticket_url ~ '^https://');
