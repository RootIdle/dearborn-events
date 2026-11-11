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

### App (v2 look and screens), 2026-11-11
- [x] Theme: tokens only (`app/src/shared/tokens.ts`), server-resolved season/holiday (`lib/theme.tsx`, cached, refreshed at Detroit midnight), Light/Dark/System, Inter + Space Grotesk + IBM Plex Sans Arabic, season and holiday motifs (`components/season-art.tsx`).
- [x] Tabs: Home, Map, Plan, Circle, Me. Removed v1: Explore, City, Saved tabs, likes and hearts, weather, festive animations (Skia and expo-sensors dropped), launch animation, category pages.
- [x] Screens: Home, Event detail, Trending, Collections, Search, Activity, Me/Passport, Settings, Notifications (per type, push and email), Onboarding (6 steps, 13+ gate, "Just browse" kept for Apple 5.1.1), Plan tab + new plan + plan page (votes, lock, meetup, rides), Circle (feed, Moments, requests), Compose, Friends, Post, Event wall, Map, Host mode, check-in card (QR code, geofence, vibe report).
- [x] Deep links: /events/{id}[?notice=changed], /plans/{id}, /posts/{id}, /collections/{key} (`lib/links.ts`), push payload `link` + `notification_id`.
- [x] Typecheck and lint clean; web build renders Home, Event and Arabic Home against the local database.

### Database (all local, not pushed)
- [x] 20261114020000_v2_feed: trending with rank change (`trending_ranked`), collections.
- [x] 20261114030000_v2_social: friends, blocks/mutes, friends going (bundled activity), follows, crew plans and rides, posts/Moments/walls, reports (auto-hide at 3), blocked words, check-ins (300 m, teens' coordinates never stored), vibe (10+ reports in 30 min), stamps, passport, Circle feed, Activity, org_members, Moments bucket.
- [x] 20261114040000_v2_social_links: get_post, push_opened.
- [x] 20261114050000_v2_host: check-in codes (server secret), host scan/update/crowd/moderate.
- [x] `supabase/tests/social.sql`: 37 checks, all passing (run command in the file).

## Next (not done yet)
1. **Console (admin portal at /admin):** review queue for `review_status = pending_review` (approve/decline with reason, possible-duplicate compare, bulk approve per source, the `auto_publish` switch), file import (CSV/ICS/PDF to `import_jobs`/`import_rows` review table), seasons and holidays scheduler with date slider and live preview, theme override, post/Moment moderation queue (post_reports), roles (city staff, moderator, organizer members), organizer Create event with EN/AR fields and recurrence, organizer dashboard.
2. **Sender (ingest/src/notify.ts):** push the `activity` rows with caps (2 social/day, 1 promo/week), quiet hours 10 PM to 8 AM (1 AM during Ramadan), exempt changes/cancellations, reminders 2 h before, weekly picks Thursday 5 PM, season drops, TBA "dates set" alerts; event-changed rows with `?notice=changed`; purge check-in coordinates after 30 days and expired Moments.
3. **Emails:** restyle welcome / going (RSVP confirmation) and add reminder and event-changed from `docs/v2-spec/emails`, in the recipient's language.
4. Restyle sign-in sheet and Edit profile; teen defaults on the profile screen.
5. Re-run the admin pen test (`node admin/scripts/pentest.mjs`) with the new tables; App Store privacy answers (location, camera, photos, contacts not used); app.json permission strings for camera and location.
6. Build 2.0.0 (new native modules: camera, location, svg, QR) and TestFlight.

## Not built on purpose (ask to change)
- Crew chat on the plan page (on the board, not in the spec text): skipped for moderation load.
- Circle polls and "Rising organizers" on Trending.
- Phone sign-in and contact matching (decision: email + Apple/Google); friends are found by username and invite link.
- Passport partner perks (Phase 2).

## Blockers / needs from Walid
- Nothing is pushed. When ready: `npx supabase db push`, then `cd ingest && npx tsx --env-file=.env.production src/seed.ts`. The 1.0.2 app keeps working on the new schema; new feed events will wait for review until the console's review queue ships, so push the database together with the console.
