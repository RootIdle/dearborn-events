-- Event images from the City of Dearborn's event pages or its Instagram (@dearborn).

alter table events
  add column image_source     text check (image_source in ('city', 'instagram', 'organizer')),
  add column image_post_url   text,         -- Instagram post the image came from
  add column city_page_url    text,         -- the event's page on dearborn.gov
  add column image_checked_at timestamptz;  -- last time we looked for a city banner (re-checked weekly)

-- The city's own Instagram: event flyers and new events not on the calendar.
insert into instagram_accounts (username, display_name, default_venue)
values ('dearborn', 'City of Dearborn', null)
on conflict (username) do nothing;
