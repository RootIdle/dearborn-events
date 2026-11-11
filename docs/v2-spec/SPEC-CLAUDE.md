# CLAUDE.md: Dearborn Pulse

You are building **Dearborn Pulse**, a city events app for Dearborn, Michigan, with a social layer, prepared as a concept for Ford Motor Company. Read this file first, then `docs/`. Everything you need to start is in this folder.

## What we are building

1. **Mobile app** (iOS + Android): discover events, see which friends are going, RSVP, plan nights out with friends (Crew Plans), check in, collect Passport stamps. English and Arabic (right-to-left). Light and dark mode. Seasonal and holiday theming.
2. **Host mode** inside the app for organizers on event day: scan check-ins, post updates, set the live crowd report, moderate the event wall.
3. **Web console** (one site, role-based): Admin, City staff, Moderator and Organizer views. Create and approve events, import sources (including PDF/CSV/ICS), schedule seasons and holidays, view analytics.
4. **One backend** with one REST API serving all three.

## Where things are

| Path | What it is |
| --- | --- |
| `KICKOFF_PROMPT.md` | The first task to run |
| `docs/01-product-overview.md` | Vision, users, scope, principles |
| `docs/02-developer-spec.md` | Architecture, roles, data model, API, ingestion, theming, i18n, notifications, deep links, email, social, security, analytics |
| `docs/03-screens.md` | Every screen: purpose, sections, states, interactions, data, route |
| `docs/04-design-system.md` | Colors, type, spacing, components, accessibility rules |
| `docs/05-content-and-sources.md` | Where every real event came from, with links |
| `docs/06-open-questions.md` | Decisions still owed by Ford, the City or legal |
| `design/tokens.json` | Design tokens (light, dark, seasons, holidays) |
| `design/reference/*.dc.html` | Original design boards, for layout and styling reference only |
| `data/seed/*.json` | Real seed data: magazine events, recurring City events, venues, orgs, seasons, holidays |
| `data/source/dearborn_magazine_events.csv` | Original import file from the Discover Dearborn magazine |
| `i18n/en.json`, `i18n/ar.json` | UI strings in both languages |
| `db/schema.sql` | PostgreSQL + PostGIS schema |
| `api/openapi.yaml` | API contract (v1) |
| `emails/*.hbs` | Email templates (welcome, RSVP confirmation, reminder, event changed) |
| `reference-code/` | Reference logic for theme resolution, de-duplication and deep links, with test cases |

Live design canvas (clickable prototype): https://claude.ai/artifact/9YaucVxV7yZEF5NBJvcdb2
Developer spec doc (same content as `docs/02`): https://claude.ai/artifact/7KMc7VQaV2bSqGrT5W6Bgw

## Stack (decided, do not change without asking)

- Monorepo: pnpm workspaces + Turborepo.
- `apps/mobile`: React Native with Expo (TypeScript), Expo Router, expo-notifications, expo-linking.
- `apps/console`: Next.js (App Router, TypeScript).
- `apps/api`: Node.js with NestJS (TypeScript), REST under `/v1`.
- `packages/shared`: types, design tokens, i18n strings, theme resolver, validation (zod).
- Database: PostgreSQL 16 + PostGIS. Migrations from `db/schema.sql` as the starting point.
- Jobs: BullMQ on Redis (ingestion, push fan-out, email, midnight theme refresh).
- Push: APNs + FCM via Expo push service to start.
- Email: transactional provider (Postmark or SendGrid), templates from `emails/`.
- Time zone for all event logic: `America/Detroit`.

## Hard rules

1. **No fake data, ever.** Seed only from `data/seed/`. Events there are real (Discover Dearborn magazine, Fall 2026 to Winter 2027) or real recurring City events marked `date_status: "tba"`. Never invent events, people, counts, ratings or reviews. In UI previews and tests, use bracketed placeholders like `[Friend 1]`, `[n]`, `[#]`.
2. **Arabic and RTL from day one.** Every string goes through i18n. Use logical layout (start/end), never left/right. Test every screen in `en` and `ar`.
3. **Light and dark from day one.** Colors only from tokens. Text on an accent fill is always ink `#0B1020`. Accent used as text uses the `accentText` value for the current mode.
4. **Theme is server-resolved.** The app renders the season + holiday the API returns from `GET /v1/theme/active`. Logic is in `reference-code/resolveTheme.ts`.
5. **Permissions on the server.** The UI hides what a role cannot do, but the API enforces it on every request.
6. **Every notification and email deep-links** to the exact screen it mentions (see spec, "Deep links").
7. **No scraping.** Sources are official feeds, APIs, uploaded files or organizer consent.
8. **Accessibility:** WCAG 2.2 AA, 44 px touch targets, labels on icon buttons, 4.5:1 text contrast in every mode and accent.
9. **Copy style:** concise, human. Do not use em dashes in UI copy, emails or notifications.
10. **Ask before** changing the stack, the data model in ways that break the spec, or anything in `docs/06-open-questions.md`.

## Working style

- Build in vertical slices (API + console + app for one feature) and keep `main` green.
- Write tests alongside code: unit tests for the theme resolver, de-dupe, permissions and deep-link routing; API integration tests for each endpoint; a Playwright smoke test for the console; Detox or Maestro flows for onboarding, RSVP and tapping a push.
- Keep a `PROGRESS.md` at the repo root: what is done, what is next, open blockers.
- When something in the docs is ambiguous, pick the option closest to the design canvas, note the assumption in `PROGRESS.md`, and continue.

## Definition of done (per feature)

- Matches the screen spec in `docs/03-screens.md` in both languages and both modes.
- API endpoint documented in `api/openapi.yaml` and covered by tests.
- Role checks enforced server-side.
- No hard-coded strings or colors.
- Deep links work for anything a notification or email can point to.
