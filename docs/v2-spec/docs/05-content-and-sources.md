# 05. Content and sources

The app launches with real content only. Two seed sets, both in `data/seed/`:

## 1. Discover Dearborn magazine, Fall 2026 to Winter 2027
- Raw extraction: `data/source/dearborn_magazine_events.csv` and `.json` (12 events, columns match the Event model).
- Seed: `data/seed/events.magazine.json` with expanded occurrences in America/Detroit local time. Status `pending_review`, so the first admin task in staging is to approve them through the console (this exercises the review flow).
- `needs[]` lists what the magazine did not say (ticket prices, Camp Dearborn street address, 5K start time, Magical Mystic times, Youth Musical show title). Show "Details coming soon" for those fields. Do not fill them from memory; confirm with the organizer.
- Arabic titles are provided; Arabic descriptions are `null` until translated (see open question 6).

| Event | Dates | Venue |
| --- | --- | --- |
| MI Bright Lights | Nightly Nov 13 to Dec 30, 2026, 6 to 10 PM | Camp Dearborn, Milford |
| MI Bright Lights 5K Run/Walk | Thu Nov 12, 2026 | Camp Dearborn |
| Magical Mystic | Sat Dec 5 and Sat Dec 19, 2026 | Mystic Creek Clubhouse, 1 Champions Circle, Milford |
| Santa Under the Stars | Sat Dec 12, 2026, 5 to 8:30 PM | Camp Dearborn |
| Dearborn Civic Theatre Youth Musical | Jan 22 and 23, 2027 at 7 PM; Jan 24 at 2 PM | Michael A. Guido Theater, FCPAC |
| Art Daze | Nov 17, Jan 19, Feb 16 at 6 PM ($15) | Kosch Activity Room, FCPAC |
| Dearborn Specials Dance | Dec 8, Jan 12, Feb 9 at 6 PM ($5) | Studio A, FCPAC |
| Holiday Craft Night | Dec 15, Feb 2 at 6 PM ($12) | Wet Rooms, FCPAC |
| Pizza & Bingo | Nov 24, Jan 26 at 6 PM ($13) | Wet Rooms, FCPAC |
| Gym Nights | Thursdays 6:30 PM, no Nov 12 | The Center Gym, FCPAC |
| Swim Nights | Wednesdays 6 PM, no Nov 25 | The Center Pool, FCPAC |
| Senior Commission Meeting | Nov 16, Jan 25, Feb 22 at 1 PM (free) | FCPAC |

FCPAC = Ford Community & Performing Arts Center, 15801 Michigan Ave.

## 2. Recurring City events (Date TBA)
`data/seed/events.city-recurring.json`. Real City of Dearborn events that recur every year but have no confirmed 2027 dates. `date_status = tba`, no occurrences. They fill seasons and holidays the magazine does not cover. When the City confirms dates, an admin adds occurrences and the "Date TBA" pill disappears. Exception: Shop Small has a real date (Sat Nov 28, 2026).

Memorial Day Parade, Dearborn Homecoming Festival, Dearborn Summer Market, Downtown Dearborn Movies, Under the Stars, Dearborn Haunted Trail, Downtown Dearborn Shop Small, Dearborn Wanderlights, Noon Year's Eve, Ramadan Nights in West Downtown, Community Eid Breakfast, Heritage Month at the Arab American National Museum.

## Venues and organizations
`data/seed/venues.json`, `data/seed/organizations.json`. Coordinates are `null` on purpose: geocode on import and have an admin confirm. FCPAC rooms are child venues of FCPAC so the Map shows one pin.

## Placeholders
People, counts and analytics in the designs are bracketed placeholders (`[Friend 1]`, `[n]`, `[Δ]`). In the build these come from real data. Empty states replace them when there is no data. Never seed fake users, posts or RSVPs in production. Staging test accounts must be clearly named `Test User 1`, etc.

## Source links
| Source | URL | Use |
| --- | --- | --- |
| City of Dearborn calendar | https://dearborn.gov/index.php/calendar | Ask City Communications for the ICS feed |
| Memorial Day Parade | https://dearborn.gov/MemorialDay | Seed reference |
| Under the Stars | https://dearborn.gov/UnderTheStars | Seed reference |
| Dearborn Specials | https://dearborn.gov/Specials | Organizer page |
| Senior Services | https://dearborn.gov/Seniors | Organizer page |
| Camp Dearborn | https://campdearborn.com | Organizer page |
| MI Bright Lights | https://mibrightlights.com | Tickets |
| Dearborn Civic Theatre | https://dearborntheater.com | Tickets |
| Ticketmaster Discovery API | https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2 | Phase 2 sync, 5,000 calls a day on the free key |
| Eventbrite changelog | https://www.eventbrite.co/platform/docs/changelog | Confirms public search was removed; organizer OAuth only |
