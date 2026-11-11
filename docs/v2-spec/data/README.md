# Data

- `source/` raw extraction from the Discover Dearborn magazine (Fall 2026 to Winter 2027).
- `seed/` ready-to-load seed files. Load order: seasons, holidays, organizations, venues, events.magazine (status pending_review), events.city-recurring (date_status tba).

Rules for the seed script (Milestone 1):
- Convert `start_local` / `end_local` to timestamptz using America/Detroit (DST aware). `time_known: false` means only the date is known.
- MI Bright Lights uses `recurrence`; expand it into occurrences (one per night, 6 to 10 PM) with the same code path organizer recurring events use.
- Coordinates are null on purpose. Geocode in the seed step and flag for admin confirmation; never hard-code guessed coordinates.
- Keys (`key` fields) are stable slugs; use them for idempotent upserts and for deep links in development.
- Do not seed users, friends, posts or RSVPs in production. Staging test accounts are named "Test User 1", "Test User 2", etc.
