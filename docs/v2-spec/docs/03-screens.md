# 03. Screens

Per-screen build notes. The approved visual design for each screen is in `design/reference/` (open the matching `.dc.html` file, see `design/reference/README.md`). Every screen must work in English (LTR) and Arabic (RTL), light and dark, and under every season and holiday accent. Placeholders in brackets like `[Friend 1]` or `[n]` mean "real data goes here"; never ship invented names or numbers.

Shared rules for every app screen:
- Theme comes from `GET /v1/theme/active` (cached, refreshed at local midnight). Never compute the season on the device.
- States to build: loading (skeletons, not spinners), empty, error with retry, offline (cached content + banner).
- Bottom tab bar: Home, Map, Plan (center), Circle, Me. Active tab uses `accentText`.
- Every tappable thing is at least 44 px and has a screen reader label in both languages.

## Mobile app

### Onboarding (`Onboarding.dc.html`)
Six steps, skippable after step 2.
1. Language: English or العربية. Switches layout direction immediately.
2. Sign in: phone or email one-time code. Age gate (13+). Teens 13 to 17 get the restricted defaults from the spec.
3. Interests: multi-select chips (Family, Arts, Sports, Food, Community, Faith & Culture, Nightlife, Outdoors).
4. Neighborhoods: multi-select (East Dearborn, West Dearborn, Downtown, Fairlane, Southend, Camp Dearborn). Used for "near you" when location is off.
5. Friends: contact matching (hashed phone numbers) with clear consent copy; skippable.
6. Notifications: explain the caps and quiet hours in one line, then the OS prompt. Ask only here, never on first launch.
Finish → Welcome email queued, land on Home.
Route: `/onboarding`. Data: `PUT /v1/me/preferences`, `POST /v1/me/push-tokens`.

### Home (`Main.dc.html`)
Sections in order:
- Header: greeting, avatar, notifications bell with unread dot.
- Season or holiday banner (`HolidayBanner.dc.html`) with motif art, title and one CTA to the collection (`/collections/{key}`). Copy comes from the HolidayOverlay or Season row, in the user's language.
- Live now: horizontal cards of occurrences happening now, with friend avatars and vibe chip (vibe only when the 10-report threshold is met).
- Trending #1 hero: large card, rank badge, date, venue, "Going" button.
- Your circle is going: events with friends RSVP'd ("[Friend 1] + [n] friends").
- Picks for you: interest-matched events.
- Date TBA row: recurring City events with `date_status = tba` show a "Date TBA" pill and "Notify me when dates are set" instead of RSVP.
Props on the design board: `mode`, `season`, `holiday`, `lang`.
Route: `/`. Data: `GET /v1/feed/home`.

### Trending (`Trending.dc.html`)
Tabs Today, This weekend, This month. Ranked list with rank change indicator (up, down, new). Each row: rank, poster color tile, title, date, venue, friend count, Going toggle.
Route: `/trending`. Data: `GET /v1/trending?range=`.

### Event detail (`Event.dc.html`)
- Hero with poster, category chip, title, date and time line, venue line (Camp Dearborn shows "Milford" and an off-map note).
- Primary action row: I'm going / Interested, Share, Start a crew plan.
- Friends going (respect private RSVPs).
- Vibe check (crowd, lines, energy) when threshold met, else "Not enough reports yet".
- About, price text, registration text, organizer card with verified badge, phone and website.
- Getting there: map snippet, parking text, accessibility tags, Directions button.
- Event wall: locked until RSVP.
- Banners: "Date TBA", "Time or place changed" (`?notice=changed`), "Cancelled", "This event has ended" + similar events.
- Missing data from `needs[]` shows as "Details coming soon" for that field, never a guess.
Route: `/events/{id}`. Data: `GET /v1/events/{id}`, `PUT/DELETE /v1/events/{id}/rsvp`.

### Crew Plan (`Plan.dc.html`)
- Plan title, owner, members, closes-at countdown.
- 2 to 3 event options with vote bars; tap to vote, tap again to change.
- When locked: winning event, meetup point, ride offers with seats (claim or offer).
- Invite friends sheet.
Vote counts start at 0. Ties go to the earliest event. Owner can lock early.
Route: `/plans/{id}`. Data: `/v1/plans`, `/v1/plans/{id}/votes`, `/v1/plans/{id}/rides`.

### Circle (`Circle.dc.html`)
Feed of friend activity: check-ins, going-together posts, polls, badges, Moments (24 h). Each card has one action (Join, Vote, I'm going). Report and hide in the overflow menu.
Route: `/circle`, `/posts/{id}` opens a post. Data: `GET /v1/posts?scope=circle`.

### Map (`Map.dc.html`)
Map of published events in a date range. Pins colored by category, selected pin shows a bottom card. FCPAC (15801 Michigan Ave) is a cluster pin. Events outside the map bounds (Camp Dearborn, Milford) appear as a chip "Camp Dearborn · Milford" that opens a list. Filter chips: Today, Weekend, Free, Family, Near me.
Map tiles do not flip in RTL; the UI chrome does.
Route: `/map`. Data: `GET /v1/events?near=&from=&to=`.

### Me / Passport (`Profile.dc.html`)
Profile header, stamps grid (neighborhood stamps plus limited season and holiday stamps), monthly streak, friends-only leaderboard, upcoming RSVPs, settings entry (language, theme Light/Dark/System, notifications per type and channel, privacy, delete account).
Route: `/me`. Data: `GET /v1/me/passport`, `/v1/me/preferences`.

### Notifications and Activity (`Notifications.dc.html`)
Lock-screen push examples, in-app Activity list (every push also lands here, plus capped ones), and the notification rules table. Settings screen toggles per type for push and email.
Route: `/activity`. Data: `GET /v1/me/activity`.

### Push tap flow (`PushFlow.dc.html`)
Shows a push tapped from the lock screen opening the exact Event, Plan or Circle post, with Home under it in the back stack. Includes the routes table. Build with Expo Router + Universal Links / App Links.

### Host mode (`HostMode.dc.html`)
Available to org Owner, Editor and Door staff for their events. Tabs: Scan (QR camera, manual code entry, counter starts at 0), Update (post to RSVP'd users, counts toward social cap), Crowd (set live crowd level), Wall (pin, hide).
Route: `/host/{occurrenceId}`. Data: `POST /v1/occurrences/{id}/checkins`.

## Web console

All console routes require sign-in with MFA; SSO for Ford and City staff. Navigation is role-filtered on the client and enforced on the server.

### Organizer dashboard (`Organizer.dc.html`)
For an organization (example: Camp Dearborn). KPI tiles (Going, Show-up rate, Brought by friends, Page views) with placeholder values until real data exists. RSVPs over time chart (empty state is a grey placeholder, never fake lines). Upcoming events list with status chips. "How people found you" source mix.
Route: `/console/org/{orgId}`. Data: `/v1/console/analytics/*`.

### Create / edit event (`CreateEvent.dc.html`)
Form with live phone preview. Fields: title (EN, AR), category, dates (single, multiple, recurring with exceptions), times, venue picker or new venue, price text (EN, AR), price min/max, ticket URL, registration text, description (EN, AR), poster upload, collections. Verified orgs see Publish; new orgs see Submit for review. Arabic fields show RTL inputs.
Route: `/console/events/new`, `/console/events/{id}`. Data: `POST/PATCH /v1/console/events`.

### Admin: seasons and holidays scheduler (`Admin.dc.html`)
- Date slider and jump chips (Today, Thanksgiving, Christmas, NYE, Ramadan, Eid, Heritage, July 4, Halloween) to preview any date.
- Live phone preview of Home under the resolved theme.
- Holidays table: name, window, enabled toggle, "estimated" flag for Ramadan and Eid.
- Manual override (season + holiday) with an active switch.
- Approval queue with real submissions; approve or decline with reason; duplicate flag.
- Links to Event sources and Add event.
Route: `/console/admin`. Data: `/v1/console/seasons`, `/holidays`, `/theme-override`, `/review-queue`.

### Event sources (`Sources.dc.html`)
- Sources list: Organizer submissions, City calendar (ICS, pending feed URL), Ticketmaster, Eventbrite (per organizer), File import. Status, last sync, Sync now.
- Import review table for an uploaded PDF/CSV/ICS: one row per parsed event with title, dates, venue, price, `needs[]`, duplicate flag, include checkbox. Publish selected.
- Add event form for admins (publishes without review).
Route: `/console/sources`, `/console/imports/{id}`. Data: `/v1/console/sources`, `/v1/console/imports`.

### Live demo (`LiveDemo.dc.html`)
Not a screen to ship. It is a working model of the end-to-end flow (organizer submit → admin approve → app list, magazine import that skips duplicates). Use it as the acceptance test for Milestones 4 and 5.

### Emails (`Emails.dc.html`)
Welcome, RSVP confirmation and Reminder in English and Arabic. Templates in `emails/`.

## Showcase boards
`Seasons.dc.html`, `Holidays.dc.html`, `LightMode.dc.html`, `HolidayHome.dc.html`, `Arabic.dc.html` are grids of the screens above under different props. Use them for visual QA, not as separate screens.
