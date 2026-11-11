# Reference code

Small, tested TypeScript modules that encode the rules the design depends on. Move them into `packages/shared` in Milestone 1 and keep the tests.

| File | Rule |
| --- | --- |
| `resolveTheme.ts` | Override > enabled holiday in window > season. Collection-only overlays (Small Business Saturday) never change the theme. |
| `dedupe.ts` | Normalized title + local date + venue within 1 km. |
| `deepLinks.ts` | One link format for push, email and SMS; rejects other domains and bad ids. |
| `reference.test.ts` | Runs against the real seed data in `data/seed/` and `design/tokens.json`. |

Run: `npx tsx --test reference-code/reference.test.ts`
