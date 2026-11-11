# 02. Developer spec

Source of truth for how to build Dearborn Pulse. Mirrors the spec doc at https://claude.ai/artifact/7KMc7VQaV2bSqGrT5W6Bgw (as of Nov 11, 2026), with diagrams converted to Mermaid.

## 1. Overview

Dearborn Pulse is a city events app with a social layer: people see what is happening in Dearborn, which friends are going, and plan nights out together. It ships as two surfaces on one backend: a mobile app for residents and a web console for admins and organizers.

| Surface | Users | Core jobs |
| --- | --- | --- |
| Mobile app (iOS + Android) | Residents and visitors | Discover, RSVP, plan with friends, check in, collect Passport stamps |
| Mobile app, Host mode | Organizers on event day | Scan check-ins, post updates, set the live crowd report, moderate the event wall |
| Web console | Super admin, city staff, moderators, organizers | Create and approve events, manage sources and imports, schedule seasons and holidays, view analytics |

## 2. Architecture

```mermaid
flowchart TB
  app[Mobile app: iOS + Android, Host mode] --> api
  console[Web console: admins and organizers] --> api
  api[API + auth: REST /v1, roles checked on every request] -->|webhook event.published| partners[City partners]
  api --> events[Events + review: publish, queue, dedupe]
  api --> social[Social: friends, plans, posts]
  api --> theme[Theme: seasons, holidays, modes]
  api --> notify[Notifications: APNs + FCM, email, caps]
  events --> db[(PostgreSQL + PostGIS)]
  social --> db
  theme --> db
  notify --> db
  events --> search[(Search index, EN + AR)]
  social --> media[(Object storage + CDN)]
  sources[Event sources: City ICS, Ticketmaster, Eventbrite, PDF/CSV/ICS] --> ingest[Ingestion workers: normalize, de-duplicate, send to review]
  ingest --> db
```

Sources never write to the app directly: ingestion workers normalize and de-duplicate them into the same Postgres event store organizers write to, and the review step decides what publishes.

| Layer | Choice | Why |
| --- | --- | --- |
| Mobile app | React Native (Expo), TypeScript | One codebase for iOS and Android; built-in RTL support |
| Web console | Next.js, TypeScript | Role-based routes; shares types with the API |
| API | Node.js (NestJS), REST /v1 | Same language end to end |
| Database | PostgreSQL + PostGIS | Distance queries for the Map and "near you" |
| Search | Postgres full-text at launch, OpenSearch later | English and Arabic analyzers |
| Background jobs | BullMQ on Redis | Ingestion, push fan-out, email, midnight theme refresh |
| Media | Object storage + CDN | Posters, Moments, import files |
| Hosting | Managed cloud, staging + production | Confirm whether Ford requires its own cloud account |

## 3. Roles and permissions

One account system, one console, five roles. Permissions are checked on the server for every request; the UI only hides what a role cannot do.

| Capability | Super admin | City staff | Moderator | Organizer (verified) | Organizer (new) | Attendee |
| --- | --- | --- | --- | --- | --- | --- |
| Browse, RSVP, plan, check in | Yes | Yes | Yes | Yes | Yes | Yes |
| Create events | Yes, publish now | Yes, publish now | No | Yes, publish now | Yes, goes to review | No |
| Edit or cancel an event | Any | Any | No | Own org only | Own org only | No |
| Approve or decline submissions | Yes | Yes | No | No | No | No |
| Moderate walls, posts, Moments | Yes | No | Yes | Own events only | Own events only | Report only |
| Manage sources and imports | Yes | Yes | No | Connect own Eventbrite | Connect own Eventbrite | No |
| Seasons, holidays, featured slots | Yes | Yes | No | Request only | Request only | No |
| Verify organizers | Yes | No | No | No | No | No |
| Manage roles and users | Yes | No | No | Invite own staff | Invite own staff | No |
| Host mode in the app | Yes | Yes | No | Own events | Own events | No |

Organizer membership: a user can belong to several organizations with an org role of Owner, Editor or Door staff (scan only). Verification is per organization, granted by a super admin after document review.

## 4. Data model

Full DDL: `db/schema.sql`. The Event fields match the magazine import file so imports map one to one. All tables carry `id` (UUID), `created_at`, `updated_at`, `created_by`.

| Entity | Key fields | Notes |
| --- | --- | --- |
| Event | title{en,ar}, description{en,ar}, category, start_at, end_at, timezone, recurrence (RRULE), venue_id, organization_id, price_text{en,ar}, price_min, price_max, ticket_url, registration_text, collections[], poster_color, cover_asset_id, status, date_status, source_id, source_ref, needs[] | status: draft, pending_review, published, declined, cancelled, ended. date_status: confirmed or tba. needs[] lists missing details |
| Occurrence | event_id, start_at, end_at, cancelled | Expanded from recurrence or explicit dates; skips exceptions (e.g. no session Nov 12) |
| Venue | name{en,ar}, address, city, lat, lng, geog, parking_text, accessibility[], off_map | Camp Dearborn is in Milford, flagged off_map |
| Organization | name{en,ar}, verified, verified_at, logo_asset_id, phone, website, eventbrite_connected | |
| OrgMember | org_id, user_id, org_role | owner, editor, door_staff |
| User | display_name, email, phone, locale (en, ar), theme_pref, interests[], home_neighborhoods[], location_consent, notif_prefs{}, birth_year | |
| Friendship | user_id, friend_id, status | pending, accepted, blocked |
| Rsvp | user_id, occurrence_id, state, visibility | going, interested; friends or private |
| CheckIn | user_id, occurrence_id, method, at, lat, lng | method: ticket_scan, geofence, manual; coordinates purged after 30 days |
| CrewPlan, PlanOption, PlanVote, PlanMember, RideOffer, RideSeat | plan, options, votes, members, seats | Ties go to the earliest event |
| Post, Report | author, scope (circle, event_wall, moment), body, media, expires_at, moderation_state | Moments expire after 24 hours; auto-hide at 3 reports |
| Stamp, UserStamp | code, name{en,ar}, rule, season_or_holiday, limited | |
| Season | key, start_md, end_md, accent, accent_text_light, accent_text_dark | Four rows |
| HolidayOverlay | key, name{en,ar}, start_date, end_date, enabled, estimated, theme_key, banner{en,ar}, stamp_code | Ramadan and Eid rows marked estimated until confirmed |
| ThemeOverride | season_key, holiday_key, active, set_by | Manual override from the console |
| Source, ImportJob, ImportRow | type, config, status; parsed rows, duplicate_of | Review table in the console |
| Notification, EmailMessage | user, type, payload, link, locale, sent_at, opened_at | |
| AuditLog | actor, action, entity, before, after | Every approve, decline, publish, role change |

Bilingual fields are JSON keyed by locale, e.g. `title = {"en": "Santa Under the Stars", "ar": "سانتا تحت النجوم"}`. Missing Arabic falls back to English with a small "EN" tag in the UI.

## 5. API

Contract: `api/openapi.yaml`. REST, JSON over HTTPS, versioned under `/v1`. Auth: short-lived JWT access token + refresh token. App signs in with phone or email one-time codes; console adds SSO (OIDC) for Ford and City staff and requires MFA. Cursor pagination (`?cursor=&limit=`, max 50). Every response honors `Accept-Language: en | ar`.

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| POST | /v1/auth/otp/request, /v1/auth/otp/verify, /v1/auth/refresh | All | Sign in |
| GET | /v1/feed/home | App | Home sections: live now, trending, circle, picks; includes the active theme |
| GET | /v1/theme/active?date= | App, console | Resolved season + holiday overlay for a date |
| GET | /v1/events?near=&from=&to=&category=&collection= | App | Search and filter published events |
| GET | /v1/events/{id} | App | Event detail with friends going, vibe check, getting there |
| GET | /v1/trending?range=today,weekend,month | App | Ranked list with rank change |
| PUT / DELETE | /v1/events/{id}/rsvp | App | Going or interested |
| POST | /v1/occurrences/{id}/checkins | App, Host mode | Check in (geofence or ticket scan) |
| GET / POST | /v1/plans, /v1/plans/{id}/votes, /v1/plans/{id}/rides | App | Crew Plans |
| GET / POST | /v1/posts?scope=circle, /v1/events/{id}/wall | App | Circle feed and event wall |
| POST | /v1/posts/{id}/reports | App | Report a post |
| GET | /v1/me/passport | App | Stamps, streak, leaderboard |
| GET / PUT | /v1/me/preferences | App | Locale, theme, interests, notifications |
| GET | /v1/me/activity | App | In-app Activity list |
| POST / DELETE | /v1/me/push-tokens | App | Register device push token |
| POST | /v1/console/events | Organizer, admin | Create; server decides publish vs review by role |
| PATCH | /v1/console/events/{id} | Organizer, admin | Edit, cancel |
| GET | /v1/console/review-queue | Admin, city staff | Pending events and flagged duplicates |
| POST | /v1/console/review-queue/{id}/approve, /decline | Admin, city staff | Decide; writes AuditLog |
| GET / POST | /v1/console/sources, /v1/console/sources/{id}/sync | Admin | Feeds and APIs |
| POST | /v1/console/imports | Admin | Upload PDF, CSV or ICS; returns an ImportJob |
| GET | /v1/console/imports/{id} | Admin | Parsed rows with status, needs and duplicates |
| POST | /v1/console/imports/{id}/publish | Admin | Publish selected rows |
| GET / PUT | /v1/console/seasons, /v1/console/holidays, /v1/console/theme-override | Admin | Schedule, enable, override |
| GET | /v1/console/analytics/* | Organizer (own), admin (all) | RSVPs, check-ins, sources |

Webhooks: outbound `event.published` for City partners; inbound Eventbrite webhooks for connected organizers.

## 6. Event ingestion

Every source feeds the same five steps:

1. **Ingest:** a job per source pulls or receives records and stores them raw in ImportRow with the source reference.
2. **Normalize:** map to the Event schema, parse dates into America/Detroit, expand recurrences into Occurrences, geocode venues, set `needs[]` for missing time, price or address.
3. **De-duplicate:** match on normalized title + date + venue within 1 km. A match links to the existing event instead of creating one and is flagged for review. Reference: `reference-code/dedupe.ts`.
4. **Review:** verified organizers and admins publish directly; new organizers, imports and anything flagged go to the review queue.
5. **Publish:** status becomes published, search index and home feeds refresh, notifications fan out to followers and RSVP'd users.

| Source | How | Schedule | Notes |
| --- | --- | --- | --- |
| Organizer submissions | Console Create event | Real time | Primary source |
| Admin Add event | Console form | Real time | Skips review |
| City of Dearborn calendar | ICS feed, requested from the City | Hourly | The City lets residents add its calendar to Google Calendar (https://dearborn.gov/index.php/calendar); confirm a feed URL with City Communications |
| File import (PDF, CSV, ICS) | Upload, extract, review table | On demand | First import: Discover Dearborn magazine, Fall 2026 to Winter 2027, 12 events (`data/source/`) |
| Ticketmaster Discovery API | API key, radius search around Dearborn | Every 6 hours, cached | Free key allows 5,000 calls a day (https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2) |
| Eventbrite | Organizer connects own account (OAuth) | Webhook + daily | Public event search was removed in 2019; only an organization's own events are available (https://www.eventbrite.co/platform/docs/changelog) |

PDF import: extract text page by page, find date patterns and headings, propose rows with a confidence score, always route through the review table, never auto-publish, skip past dates and list them in the job summary.

No scraping of third-party sites.

## 7. Theming: seasons, holidays, light and dark

The server resolves one active theme per day; the app renders it. Order: manual override if active, else the first enabled holiday whose window contains the date, else the season for the date. Reference: `reference-code/resolveTheme.ts`. Data: `data/seed/seasons.json`, `data/seed/holidays.json`. Tokens: `design/tokens.json`.

| Key | Window | Accent (fill) | Accent text, light / dark |
| --- | --- | --- | --- |
| Spring | Mar 20 to Jun 20 | #7BD389 | #2E7D43 / #7BD389 |
| Summer | Jun 21 to Sep 22 | #FFC145 | #8A5300 / #FFC145 |
| Fall | Sep 23 to Dec 20 | #FF8A3D | #B4480E / #FF8A3D |
| Winter | Dec 21 to Mar 19 | #8CC8FF | #1F5FA8 / #8CC8FF |
| Thanksgiving | Nov 20 to Nov 27, 2026 | #F2B279 | #8A3508 / #F2B279 |
| Christmas and winter holidays | Dec 1 to Dec 26 | #4FBF7F | #1E6B43 / #4FBF7F |
| New Year's Eve | Dec 30 to Jan 1 | #B8A4FF | #5B3FC4 / #B8A4FF |
| Ramadan Nights (est.) | Feb 8 to Mar 9, 2027 | #FFC145 | #8A5300 / #FFC145 |
| Eid al-Fitr (est.) | Mar 10 to Mar 12, 2027 | #2EC4B6 | #137A70 / #2EC4B6 |
| Arab American Heritage Month | Apr 1 to Apr 30 | #7BD389 | #2E7D43 / #7BD389 |
| Eid al-Adha (est.) | May 16 to May 19, 2027 | #2EC4B6 | #137A70 / #2EC4B6 |
| July 4th | Jul 1 to Jul 4 | #4D7CFE | #2A55C9 / #8AA8FF |
| Halloween | Oct 1 to Oct 31 | #FF8A3D | #B4480E / #FF8A3D |

- Text on an accent fill is always ink #0B1020.
- A holiday overlay changes the accent, the Home banner art and copy, the #1 hero, and adds a limited Passport stamp. The season returns when the window ends.
- Small Business Saturday (Nov 28, 2026) is a collection only, with no theme change.
- Light and dark are full token sets. Users pick Light, Dark or System.
- The theme payload is cached on device and refreshes at local midnight.

## 8. Localization: English and Arabic

- Language chosen in onboarding step 1; changeable in Settings; stored on the account.
- RTL layout for Arabic with logical properties everywhere. Flip chevrons, arrows, progress and side-anchored decorative art. Do not flip media controls, maps, logos, numbers or phone numbers.
- Fonts: Inter + Space Grotesk (EN); IBM Plex Sans Arabic (AR) with slightly larger line height.
- Western digits in both languages; Arabic month names; prices keep "$".
- Event content stored per locale; missing Arabic falls back to English with an "EN" tag. Brand names (MI Bright Lights, Under the Stars) stay in Latin script.
- UI strings in `i18n/en.json` and `i18n/ar.json` with ICU plurals (Arabic has six plural forms).
- Push and email render in the recipient's language at send time.
- Release checklist: every screen screenshotted in EN/AR x light/dark.

## 9. Notifications

Social pushes get priority; everything else is capped. APNs + FCM through one notification service; every push is also written to the in-app Activity list.

| Type | Trigger | Default | Cap group |
| --- | --- | --- | --- |
| Crew plan invite, vote closing, plan locked | Plan events | On | Social |
| Friends going (bundled) | 2+ friends RSVP the same event within 24 h | On | Social |
| Saved event reminder | 2 hours before start | On | Utility |
| Event changed or cancelled | Organizer edit on an RSVP'd event | Always on | Exempt |
| Organizer update | Organizer posts to RSVP'd users or followers | On | Social |
| Weekly picks | Thursday 5 PM local | On | Promo |
| Season or holiday drop | Overlay starts | On | Promo |
| New event from followed organizer | Publish | Off | Promo |

Rules:
- Caps per user: 2 social pushes per day, 1 promo push per week. Extras go to Activity only.
- Bundle: one push for "[Friend] + [n] friends are going", never one per friend.
- Quiet hours 10 PM to 8 AM local, except a crew plan the user is in and cancellations. During the Ramadan overlay, quiet hours start at 1 AM so Ramadan Nights events can reach people after iftar.
- Organizers reach only RSVP'd users and followers; counts toward the social cap.
- Every push deep-links to the exact screen it mentions.

## 10. Deep links and automated email

One domain (`[app domain]`, to be chosen) serves iOS Universal Links and Android App Links, so the same link works from a push, an email or a text message. Reference: `reference-code/deepLinks.ts`.

| Link | Opens |
| --- | --- |
| /events/{id} | Event detail |
| /events/{id}?notice=changed | Event detail with a "time or place changed" banner |
| /plans/{id} | Crew Plan |
| /posts/{id} | Circle with that post open |
| /collections/{key} | Season or holiday collection |

- App closed: launch straight to the screen with Home underneath so Back works.
- Signed out: sign in, then continue to the same screen.
- Event ended or cancelled: open it with a clear banner and similar events.
- App not installed: the link opens the event's web page with a "Get the app" button.
- Every push payload carries `link`, `type`, `notification_id`; a tap logs `push_opened`.

```json
{ "aps": { "alert": { "title": "[Friend] + [n] friends are going", "body": "MI Bright Lights opens Friday at Camp Dearborn." } },
  "link": "https://[app domain]/events/mi-bright-lights", "type": "friends_going", "notification_id": "[id]" }
```

Automated emails (templates in `emails/`), sent through a transactional provider, rendered in the user's language (Arabic RTL):

| Email | Trigger | Contains | Personalized with |
| --- | --- | --- | --- |
| Welcome | Onboarding finished | 3 upcoming events matched to interests, app link | Name, language, interests, neighborhoods |
| RSVP confirmation | User taps I'm going | Date, time, place, tickets, organizer contact; add to calendar (.ics + Google); directions; View in app; Start a crew plan | Name, language, friends going, other saved events |
| Reminder | 24 h before the occurrence (2 h if RSVP is same-day) | Time, place, what is included, live vibe check link, update RSVP | Name, language, saved events |
| Event changed or cancelled | Organizer edits time or place, or cancels | What changed, new details, link | Always sent; cannot be turned off |

- One reminder per occurrence; none if un-RSVP'd.
- Calendar files use America/Detroit and update when the event changes.
- Every email has manage-preferences and unsubscribe links and a physical mailing address; confirm wording with Ford legal.
- Users choose email, push or both per notification type in Settings.

## 11. Social features

| Feature | Behavior | Build notes |
| --- | --- | --- |
| Friends | Two-way friendship by request; contact matching uses hashed phone numbers | Block and mute on every profile |
| Friends going | Event cards show friend avatars and counts | Precompute per user at RSVP time; never show friends whose RSVPs are private |
| Crew Plans | Owner adds 2 to 3 events, friends vote until closes_at, winner locks, meetup point and ride seats added | Ties go to the earliest event; owner can lock early |
| Rides | Driver offers seats; riders claim | No payments or location tracking in phase 1 |
| Check-in | Geofence within 300 m during the event window, or ticket scan in Host mode | Earns Passport progress; shares location only at that moment |
| Circle feed | Check-ins, going-together posts, polls, badges, each with a one-tap action | Ranked by recency + friend closeness |
| Moments | Photos posted at an event, visible 24 hours | Auto-hidden after 3 reports until reviewed |
| Event wall | Attendee-only thread per event; organizer can pin | Unlocks on RSVP |
| Vibe check | Crowd, line and energy reports from checked-in users, shown when 10+ report within 30 minutes | Prevents one person setting the vibe |
| Passport | Neighborhood stamps, limited season and holiday stamps, monthly streak, friends leaderboard | Leaderboard shows friends only |

## 12. Security, privacy and compliance

Confirm all legal points with Ford's privacy and legal teams before launch.

- Accounts: one-time code sign-in for the app; console requires MFA, SSO for Ford and City staff; sessions revocable.
- Age: 13 or older. Teens 13 to 17: private profile by default, no ride sharing, no location on check-ins, no messages from adults who are not friends.
- Location: on-device for nearby results; precise location sent only at check-in; friends see the event, never coordinates; no background tracking.
- Visibility: RSVPs visible to friends by default, or private; user can hide from Friends going entirely.
- Moderation: report everywhere; auto-hide at 3 reports; 24-hour moderator target; blocked-words list in English and Arabic.
- Retention: Moments deleted after 24 hours; check-in coordinates discarded after 30 days; in-app account deletion removes personal data within 30 days.
- Security: TLS, encryption at rest, least privilege, rate limits on auth and posting, OWASP ASVS level 2 review before launch, AuditLog for every admin action.
- Accessibility: WCAG 2.2 AA in both modes and every accent; 44 px targets; screen reader labels; Dynamic Type.

## 13. Analytics

North star: weekly users who RSVP or check in.

| KPI | Definition | Feeds |
| --- | --- | --- |
| Weekly going users | Users with 1+ RSVP or check-in in 7 days | Admin overview |
| Show-up rate | Check-ins / going RSVPs per occurrence | Organizer dashboard |
| Brought by friends | Share of RSVPs within 24 h of a friend's RSVP, invite or plan | Organizer dashboard |
| Plan completion | Crew Plans locked / started | Product |
| Source mix | RSVPs by discovery source | Organizer "How people found you" |
| Notification health | Open and opt-out rate per type | Caps tuning |
| Arabic usage | Share of sessions in Arabic | Content planning |

Client events: app_open, screen_view, event_view, rsvp_set, save_set, plan_created, plan_vote, checkin, post_created, push_opened, email_link_opened, theme_rendered (season, holiday, mode, locale). All carry pseudonymous user_id, locale, app version. No third-party ad SDKs.

## 14. Build phases

```mermaid
flowchart LR
  p1["Phase 1: MVP launch<br/>Discover, RSVP, Crew Plans<br/>Friends, Circle, Passport<br/>English + Arabic, both modes<br/>Seasons and holiday overlays<br/>Console: review, Add, import<br/>Push + email"] -->|Gate: Ford + City pilot sign-off| p2["Phase 2: Connected city<br/>City feed + Ticketmaster sync<br/>Eventbrite for organizers<br/>Passport perks with shops<br/>Organizer analytics"]
  p2 -->|Gate: legal review of payments| p3["Phase 3: Tickets<br/>In-app ticket checkout<br/>Paid promotion slots<br/>City partner integrations"]
```

Assumptions: America/Detroit for all dates; US English and Modern Standard Arabic; iOS 17+ and Android 10+.
