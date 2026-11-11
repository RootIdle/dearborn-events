# Design reference

The approved designs, exported from the design canvas (live canvas: https://claude.ai/artifact/9YaucVxV7yZEF5NBJvcdb2). Those links are private to Walid until he shares them, so these files are the copy Claude Code can read.

Each `.dc.html` file is one board: HTML markup with `{{hole}}` placeholders and a `class Component extends DCLogic` whose `renderVals()` holds all copy (EN and AR), theme tokens and the `theme()` function. Read the markup for layout and spacing, and `renderVals()` for copy and states. They are not production code; rebuild them as React Native / Next.js components.

Props on most boards: `mode` (light | dark), `season` (spring | summer | fall | winter), `holiday` (none | halloween | thanksgiving | christmas | nye | ramadan | eid | july4 | heritage), `lang` (en | ar).

| Board | Screen (see docs/03-screens.md) |
| --- | --- |
| Main | Home |
| Trending | Trending |
| Event | Event detail |
| Plan | Crew Plan |
| Circle | Circle feed |
| Map | Map |
| Profile | Me / Passport |
| Onboarding | Onboarding (6 steps) |
| Notifications | Push, Activity, rules |
| PushFlow | Push tap → screen routing |
| Emails | Welcome, RSVP confirmation, Reminder |
| HostMode | Host mode (organizer, in app) |
| Organizer | Console: organizer dashboard |
| CreateEvent | Console: create / edit event |
| Admin | Console: seasons and holidays scheduler, approval queue |
| Sources | Console: event sources, import review, add event |
| LiveDemo | Working model of submit → approve → app, and import dedupe |
| HolidayBanner | Banner component used by Home and Holidays |
| Seasons, Holidays, LightMode, HolidayHome, Arabic | QA grids of the above under different props |

`canvas.json` is the board layout on the canvas.
