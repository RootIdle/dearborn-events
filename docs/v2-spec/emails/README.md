# Email templates

Handlebars templates for the four automated emails. Approved design: `design/reference/Emails.dc.html` (EN and AR).

| File | Trigger | Notes |
| --- | --- | --- |
| `welcome.hbs` | Onboarding finished | 3 upcoming published events matched to interests |
| `rsvp-confirmation.hbs` | RSVP set to going | Event block + friends going + other saved events |
| `reminder.hbs` | 24 h before the occurrence, or 2 h if the RSVP was same-day | Use `subjectSameDay` / `headlineSameDay` for the 2 h case. Personal list: vibe check + "Can't make it?" |
| `event-changed.hbs` | Time or place changed, or cancelled | Always sent, ignores email preferences. `cancelled: true` hides the event block and uses `ctaCancelled` |

How to render:
1. Register helpers `eq` and partials `layout`, `event-block`, `personal-list` from `partials/`.
2. Build the context on the server in the recipient's locale: strings from `copy.json` (ICU-style `{name}` placeholders filled first), `dir` = `rtl` and `start` = `right` for Arabic.
3. `theme` = the active theme accent on the send date.
4. Attach an `.ics` file (America/Detroit, `UID` stable per occurrence so updates replace the old entry).
5. Add `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers.
6. Inline-CSS and test in Gmail, Apple Mail and Outlook in both languages before launch.

`sample-context.rsvp.json` is a full example context. Bracketed values are placeholders. The footer mailing address and wording must be confirmed by Ford legal.

Idempotency: one email per (user, template, occurrence), enforced by the `email_message` unique index.
