-- Reference data every environment needs (previously only in seed.sql, which also holds local test data).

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
  ('government',    'Government Meetings',  'building.columns',       120)
on conflict (slug) do nothing;

insert into sources (slug, name, kind, url) values
  ('dearborn-city-calendar', 'City of Dearborn Calendar', 'ical',
   'https://calendar.google.com/calendar/ical/websitecalendar%40dearborn.gov/public/basic.ics')
on conflict (slug) do nothing;
