-- Dearborn's community bands, from their own schedules (ingest/src/sources/bands.ts). A band's schedule is the
-- official word on its concerts; enrich.ts hides city listings that it doesn't confirm.

alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'rss', 'html', 'manual', 'tribe', 'holidays', 'thf', 'band'));

insert into sources (slug, name, kind, url) values
  ('dearborn-community-concert-band', 'Dearborn Community Concert Band', 'band', 'https://dearborncommunityconcertband.behappyaboutit.com/concerts.html'),
  ('motor-city-brass-band', 'Motor City Brass Band', 'band', 'https://www.mcbb.org/about/performances.html')
on conflict (slug) do nothing;
