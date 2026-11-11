# Version 2.0 progress

Spec: `docs/v2-spec/` (copied from Desktop\Explore Dearborn\Version 2.0.0). Branch: `v2`.

## Decisions (Walid, 2026-11-11)

| Question | Decision |
| --- | --- |
| Stack | Keep Expo + Supabase + the Vite portal. The spec's REST API is implemented as Supabase tables, RLS, RPCs and edge functions; the portal grows into the role-based console. |
| Name and look | Keep "Explore Dearborn" (name, logo, App Store listing, domain). Adopt the new design system: tokens, seasonal and holiday accents, light/dark, Inter + Space Grotesk + IBM Plex Sans Arabic. |
| Content | Seed-only, review everything: new events from feeds and imports wait in the review queue (`events.review_status`). |
| Sign-in | Email code + Apple/Google (no SMS). |

## Assumptions (change any of these by asking)

- Events already live when the v2 migration runs stay published (the 1.0.2 app shares this database; pulling them back would empty it). Everything new waits for review. To pull them back too: `update events set review_status = 'pending_review' where source_id <> (select id from sources where slug = 'admin');`
- `sources.auto_publish` lets an admin trust one feed later; it is off for every feed.
- One `events` row is one listing; its dates are `starts_at` plus `sessions` (the spec's Occurrences). RSVPs, check-ins and plans point at the event plus a date.
- 1.0.x tables (likes, attendee hearts) stay in the database until 1.0.x is retired; v2 does not use them.
- Seed: Gym Nights includes Thu Nov 26 (Thanksgiving) as printed in the seed file; The Center is usually closed that day. Confirm before approving.
- Seed: Art Daze is Nov 17 in the magazine and Nov 20 on the City calendar (flagged as a possible duplicate).

## Done

### Milestone 1: Foundation
- [x] Spec copied into `docs/v2-spec`; reference code in `app/src/shared` (resolve-theme, dedupe + possible-duplicate, deep-links, recurrence, tokens).
- [x] Tests: `cd ingest && npm test` (reference cases, recurrence, possible duplicates, SQL/TS theme parity for 426 days).
- [x] Migration `20261114000000_v2_foundation`: review status + gate on every public read path, event fields (key, date_status, needs, collections, bilingual price/registration, price range, poster color), venue and organizer fields, seasons/holiday themes/overlays/override + `active_theme()`, profile preferences + `set_my_preferences()`, RSVP visibility, import jobs/rows, `review_events()`.
- [x] Migration `20261114010000_v2_themes_seed`: seasons, holiday themes and the 2026-27 calendar.
- [x] `npm run seed` (ingest/src/seed.ts) loads organizations, venues, magazine events (pending review, duplicates skipped, possible duplicates flagged) and the City's yearly events (Date TBA). Replaces `sources/magazine.ts`.

## Next

See the milestone table in `docs/v2-spec/README.md`. Order: app shell + Home + Event (M1 app), accounts/onboarding/RSVP/emails (M2), console (M3/M4), social (M5), notifications (M6), map/trending/passport (M7), host mode + seasons console (M8), hardening (M9).

## Blockers / needs from Walid
- `npx supabase db push` for the v2 migrations, then `cd ingest && npx tsx --env-file=.env.production src/seed.ts` (only when ready; it puts 10 magazine events in the review queue and removes nothing).
