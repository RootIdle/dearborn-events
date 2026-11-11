# 06. Open questions and assumptions

Do not decide these in code. Build so the answer can be plugged in later, and ask Walid before changing anything here.

## Open questions
| # | Question | Owner | Blocks |
| --- | --- | --- | --- |
| 1 | Final product name and Ford branding rules (logo, co-branding with the City) | Ford | App store listing, app domain, email sender |
| 2 | Does the City provide an official calendar feed (ICS), and who approves City events in the console? | City of Dearborn | City source sync, City staff role |
| 3 | Who hosts and owns the data: Ford, the City, or the build partner? | Ford + City | Cloud account, privacy policy |
| 4 | Ticketing: link out to existing sellers, or in-app checkout in a later phase? | Ford | Phase 3 |
| 5 | Who confirms Ramadan and Eid dates each year, and how far ahead? | City / community partners | `estimated` flag on holiday rows |
| 6 | Who translates organizer events that arrive in English only? | Ford + City | Arabic descriptions |
| 7 | Minimum age and teen rules, confirmed by legal | Ford legal | Onboarding age gate |
| 8 | Support process for organizer verification documents | Ford / City | Verified organizer flow |

## Assumptions in place until answered
- Product name placeholder "Dearborn Pulse"; app domain `[app domain]`.
- Email footer wording and the physical mailing address are to be confirmed by Ford legal.
- The City confirms which recurring events return in 2027 and their dates.
- Ramadan Feb 8 to Mar 9, 2027, Eid al-Fitr Mar 10 to 12, and Eid al-Adha May 16 to 19 are estimates and flagged `estimated: true`.
- All dates and times in America/Detroit.
- iOS 17+, Android 10+. US English and Modern Standard Arabic.
- Ford logo intentionally not used in designs until branding rules are confirmed.
