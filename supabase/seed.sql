insert into categories (slug, name, icon, sort_order) values
  ('entertainment', 'Entertainment',        'music.note',              10),
  ('festivals',     'Festivals & Markets',  'sparkles',                20),
  ('arts-culture',  'Arts & Culture',       'paintpalette',            30),
  ('family',        'Family & Kids',        'figure.2.and.child.holdinghands', 40),
  ('sports-rec',    'Sports & Recreation',  'figure.run',              50),
  ('library',       'Library',              'books.vertical',          60),
  ('seniors',       'Seniors',              'person.2',                70),
  ('community',     'Community',            'person.3',                80),
  ('food-help',     'Food Assistance',      'basket',                  90),
  ('elections',     'Elections',            'checkmark.seal',         100),
  ('city-services', 'City Services',        'building.2',             110),
  ('government',    'Government Meetings',  'building.columns',       120);

insert into sources (slug, name, kind, url) values
  ('dearborn-city-calendar', 'City of Dearborn Calendar', 'ical',
   'https://calendar.google.com/calendar/ical/websitecalendar%40dearborn.gov/public/basic.ics');

-- Sample sponsor so the featured card renders in local dev.
with b as (
  insert into businesses (name, tagline, description, website, phone, address, category)
  values ('Sample Café', 'Fresh pastries & Arabic coffee', 'Placeholder sponsor for local development.',
          'https://example.com', '313-555-0100', '13000 Michigan Ave, Dearborn, MI', 'restaurant')
  returning id
)
insert into featured_placements (business_id, slot, starts_on, ends_on, status, cta_label)
select id, 'week',
       (now() at time zone 'America/Detroit')::date,
       (now() at time zone 'America/Detroit')::date + 6,
       'active', 'Visit website'
from b;
