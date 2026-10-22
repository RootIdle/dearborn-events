# Explore Dearborn

exploredearborn.com

iOS app (Android later) for Dearborn events, city alerts, and a paid featured-business slot.

| Folder | What |
|---|---|
| `app/` | Expo (React Native + TypeScript, Expo Router, SDK 57) |
| `supabase/` | Postgres schema (`migrations/`), seed data, email templates, local config |
| `ingest/` | Node scripts that pull events into Supabase (city calendar, Instagram) |

## Run locally

Requires Docker Desktop running.

```bash
npx supabase start            # local DB + API (ports 243xx — Windows reserves ports above 49152 dynamically)
cd ingest && npm run ingest   # pull the city calendar (add -- --dry to just preview)
cd ../app && npx expo start   # scan the QR code with Expo Go on your iPhone
```

- `app/.env` points at this PC's LAN IP so the phone can reach Supabase; update it if the IP changes.
- Supabase Studio (browse tables, edit sponsors/alerts/drafts): http://127.0.0.1:24323
- **Local sign-in emails don't leave this PC.** They land in Mailpit: http://127.0.0.1:24324 — open it to read the 6-digit code.
- New migrations: `npx supabase migration up --local`. Full reset (wipes data): `npx supabase db reset`, then re-run the ingest.

## App structure

| Tab / screen | What |
|---|---|
| Discover | Greeting, search, category tiles, alert banner, featured sponsor, rails: Today · This weekend · New from local spots (Instagram) · Popular · Coming up |
| Explore | Search (title/venue/organizer), date + category filters |
| Saved | Signed-in user's upcoming saved events |
| Profile | Account, alerts, suggest an event, advertise, legal, sign out, **delete account** (App Store requirement) |
| Event | Hero image, host, "N interested", date/location/price, add to calendar, directions, share, sticky action bar |

Placeholder links (contact email, sponsor page, privacy, terms) live in `app/src/constants/app.ts`.

## Arabic / English

- Toggle: **Profile → Language** (English | العربية). First launch follows the phone's language. Choice is saved on the device.
- UI strings: `app/src/i18n/en.ts` (source) and `ar.ts`. `t('event.imGoing')`, plurals via `{ count }` — Arabic uses all six plural forms (zero/one/two/few/many/other). Arabic dates use Western digits (`ar-u-nu-latn`); change in `intlLocale()` if you prefer ٠١٢.
- Layout mirrors via a root `direction: 'rtl'` (works in Expo Go). In real builds the app also flips native RTL (tab order, back-swipe) with a one-time automatic restart on switching. Use `start`/`end`/`marginStart` — never `left`/`right` — in new styles, and `chevron.forward`/`chevron.backward` icons.
- Event content: `events.title_ar` / `description_ar`, filled by `npm run translate` (Claude; re-translates only when the English changes; runs in the GitHub workflow after ingest). Instagram drafts include Arabic from extraction. Sponsors: `businesses.tagline_ar` / `featured_placements.headline_ar`. Anything untranslated falls back to English.
- Have a native speaker review `ar.ts` before launch — especially tone and the Dearborn-specific terms.

## Social (phase 1)

- **RSVPs**: the heart = *Interested* (private, counted); **I'm going** = public RSVP. One row per user/event in `saved_events.status`.
- **Who's going**: `event_attendees()` returns "Sarah K."-style names for Going users who haven't turned off *Show me on events I'm going to* (Profile → Edit profile). Hidden users still count toward totals.
- **Names**: never taken from email. Email sign-ups are asked for a name after their first code; Apple/Google pass it through.
- **Popular** ranking: `popularity()` = 2 × going + interested.
- **Share links**: until a domain exists, shares carry an app link (`exploredearborn://e/<id>`, `exp://…/--/e/<id>` in Expo Go). Once the domain is live, set `App.webUrl` in `app/src/constants/app.ts`, host a small `/e/<id>` web page (event preview + App Store link), and add `ios.associatedDomains: ["applinks:<domain>"]` to `app.json` so links open the app directly.
- Later phases (not built): follow organizers/venues, event Q&A with Claude pre-moderation, photo galleries. Anything user-written needs report/block/filter (App Store guideline 1.2).

## Sign-in setup

Email code works out of the box. Apple and Google are built but hidden until configured:

**Sign in with Apple** (needs the Apple Developer account, works only in a real build — not Expo Go)
1. In Apple Developer → Identifiers, enable *Sign in with Apple* for the app's bundle ID (`com.exploredearborn.app`).
2. In Supabase (hosted) → Authentication → Providers → Apple: enable, add the bundle ID as a Client ID.
3. Set `EXPO_PUBLIC_AUTH_APPLE=1` in `app/.env` and make a build with EAS.

**Google**
1. Google Cloud Console → APIs & Services → Credentials → *OAuth client ID* (type: Web application). Authorized redirect URI: `https://<project>.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → Providers → Google: paste client ID + secret.
3. Supabase → Authentication → URL Configuration → add redirect URLs `exploredearborn://**` and `exp://**`.
4. Set `EXPO_PUBLIC_AUTH_GOOGLE=1` in `app/.env`.

Apple's rule: if you offer Google sign-in you must also offer Sign in with Apple — ship them together.

**Email in production:** configure a real SMTP sender (e.g. Resend, Postmark) in Supabase → Authentication → SMTP, and paste `supabase/templates/otp.html` as the Magic Link and Confirm Signup templates.

## Data sources

| Source | How | Notes |
|---|---|---|
| City of Dearborn calendar | iCal feed, `npm run ingest` | ~200 events / 6 months; categories inferred by keyword in `ingest/src/lib/normalize.ts`. Closures, siren tests and Election Day also become **alerts**. |
| Instagram | Meta Business Discovery API + Claude, `npm run ingest:instagram` | Drafts go to a review queue; nothing publishes without approval. |

### Instagram setup

Uses Meta's official API (no scraping). It can read public posts from **Business/Creator** accounts — most venues, restaurants and organizations.

1. Convert an Instagram account you own to a Business account and link it to a Facebook Page.
2. developers.facebook.com → create an app (type *Business*) → add the *Instagram* product.
3. Generate a User access token with `instagram_basic`, `instagram_manage_insights`, and `pages_read_engagement` (or `pages_show_list`) — plus `ads_read` if your Page role comes through Business Manager; exchange it for a long-lived token (60 days).
4. Get your Instagram Business Account ID (`GET /me/accounts?fields=instagram_business_account`).
5. In `ingest/.env` set `IG_USER_ID`, `IG_ACCESS_TOKEN`, and `ANTHROPIC_API_KEY` (from console.anthropic.com).
6. Add accounts to watch in Studio → `instagram_accounts` (`username` without @, optional `default_venue`).

Then:

```bash
cd ingest
npm run ingest:instagram -- --test "Live jazz this Friday 8pm at Café X, 13000 Michigan Ave. Free!"  # try Claude on a caption
npm run ingest:instagram   # check all watched accounts; new event posts become drafts
npm run review             # approve / reject drafts in the terminal
npm run translate          # Arabic titles/descriptions for new or changed events
npm run check:city         # check each city event's dearborn.gov page; queue location/time/link/image fixes
npm run review:updates     # approve or reject those fixes (nothing goes live until approved)
```

How it works: for each new post, Claude (claude-opus-5-5) reads the caption **and the flyer image** and returns structured fields (title, date/time, location, price, category, confidence). Non-events, past events, out-of-area events and duplicates of calendar events are filtered out. Flyers are copied to Supabase Storage because Instagram image links expire. Approving a draft (via `npm run review` or setting `status = 'approved'` in Studio) publishes it instantly through a database trigger.

## Event images

Order of preference, never overwritten by a lower source:
1. **City website**: `npm run check:city` matches each calendar event to its `dearborn.gov/events/YYYY/MM/DD/slug` page (date + title) and compares the page with the feed: the place code ("The Center", "HFCL", mapped to a full address in `CITY_PLACE_CODES`), the date and time, the "More info" link and a real banner. Differences are **proposals** in `event_corrections`; `npm run review:updates` approves or rejects them, and approved ones are re-applied after every import. *As of 2026-10-22 city pages mostly use the default seal, so images are rare; location codes are the main win.*
2. **Instagram (@dearborn and other watched accounts)** — when a post matches a calendar event (same dates, ≥75% title overlap), its flyer is attached to every matching date instead of creating a duplicate. Needs the Meta setup above.
3. **Fallback** — category artwork (gradient + icon) in the app.

## Brand

`brand/` is the Explore Dearborn brand kit (logos, favicons, tokens, guidelines in `brand/BRAND.md`); the app and website both build from it.
- Logo: map pin with a Ford Model T cut out. Use the files as-is: never redraw, recolor, rotate or re-typeset the wordmark.
- Color: `brand-teal #0e4a5c` leads; `brand-amber #f2a93b` only for the one thing that should stand out, always with ink text.
- Type: Outfit 400/500/600 (Arabic: IBM Plex Sans Arabic, since Outfit has no Arabic glyphs).
- Deliberate deviation: the page background is warm cream `#FAF5EC` instead of the kit's white (owner's choice).
- Copy: short and plain, no hype, no em dashes.
- App icon: `app/assets/images/icon.png` is the kit's icon with its rounded corners filled teal (App Store icons can't have transparency; iOS rounds them itself).

## Launch flow

Native splash (cream + mark) → animated splash (mark + wordmark) → **welcome screen** for signed-out users: drifting collage of upcoming events, Apple/Google (when enabled), *Continue with email*, *Explore as guest*, and an English/العربية switch. Shown each launch while signed out; guests can always browse (Apple guideline 5.1.1 — don't force sign-in for non-account features). Splash shows the kit's stacked logo; the welcome sheet and sign-in use the pin mark.

## Featured businesses

- One `day` and one `week` slot; the DB refuses overlapping bookings per slot.
- The app logs `impression` / `website` / `call` / `directions` to `placement_events`.
- Sponsor report: `select * from placement_stats;` (admin only).
- Create a placement in Studio: add a `businesses` row, then a `featured_placements` row with `status = 'active'`.

## Notes

- **Add to Calendar** uses `expo-calendar`, which isn't in Expo Go. In Expo Go it falls back to a Google Calendar link; the native sheet works in a development/production build.
- Ingest runs twice a day via `.github/workflows/ingest.yml` once the repo is on GitHub (needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` secrets).

## Admin portal

`admin/` is a desktop web app at **https://exploredearborn.com/admin** (Vite + React). It's unlinked, marked noindex and blocked in robots.txt. Admins sign in with an emailed code, and access is enforced by the database: `is_admin()` checks the `admins` table, and row-level security lets only admins write.

- **Review queue:** page-check proposals and Instagram drafts. Approving applies the change immediately.
- **Events:** add, edit, hide and delete. Edits to imported events are stored as approved `override` and `location` corrections, so every import re-applies them. Events you add use the `admin` source, which imports never touch.
- **Promotions:** businesses, Day and Week placements, and stats from `admin_placement_stats()`.
- **City alerts:** manual alerts. Alerts that come from the city calendar can be ended early.

Add or remove admins in **Settings → Admins** (or SQL: `insert into admins (email) values ('someone@example.com');`).

**Security model:**
- An admin is a confirmed, unbanned account whose email (read from `auth.users`, not the token) is on the `admins` list, **and** who signed in with an authenticator app in that session (`aal2`). `is_admin()` requires all of these.
- Every policy and admin function checks `is_admin()`. Anonymous visitors can't call admin functions at all.
- Every admin write is recorded in `admin_audit` (Settings → Activity log).
- /admin sends a strict Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `no-store` and noindex. Links are limited to http(s). The portal signs out after 30 minutes idle.
- Pen test: `node admin/scripts/pentest.mjs` (full test against the local stack: anon, ordinary user, admin without 2FA, banned admin, forged tokens, and a real admin as the control) and `node admin/scripts/pentest.mjs --prod` (read-only refusal checks against production). Run both after any change to policies or admin functions.

Local development: `npm --prefix admin run dev` uses `admin/.env.development`, which points at the local Supabase. Deploy happens with the site: `bash site/deploy.sh` builds the portal into `/admin`.
