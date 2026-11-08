-- Opening hours for city facilities (Dearborn Administrative Center, The Center, Henry Ford Centennial Library),
-- shown on event pages. Filled by the importer from a hand-checked list with each official source
-- (ingest/src/catalog.ts FACILITY_HOURS), so that list is the only place they change. Shape:
--   days:     open periods per weekday ("0" = Sunday), 24-hour Dearborn time; a missing day is closed
--   closed:   seasonal closures, e.g. [{ "days": [0], "from": "05-25", "to": "08-31" }]
--   closures: how the city's closure notices name the place (JS regex), e.g. "\\b(DAC|Administrative)\\b"
--   note, source
alter table venues add column if not exists hours jsonb;
