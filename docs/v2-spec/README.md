# Dearborn Pulse: build handoff

Everything a developer, or Claude Code, needs to start building the Dearborn Pulse app, its organizer Host mode, and the web console.

## How to use this with Claude Code

1. Create an empty git repo and copy this folder's contents into it.
2. Open a terminal in the repo and run `claude`.
3. Paste the prompt from `KICKOFF_PROMPT.md`.
4. Claude Code reads `CLAUDE.md` automatically on every session; it holds the stack, rules and file map.

## What's inside

- `CLAUDE.md`: project rules and file map (read first)
- `KICKOFF_PROMPT.md`: first task plus the Phase 1 milestone plan
- `docs/`: product overview, full developer spec, screen-by-screen specs, design system, content sources, open questions
- `design/`: tokens and the original design boards for reference
- `data/`: real seed data and the original magazine import file
- `i18n/`: English and Arabic UI strings
- `db/schema.sql`, `api/openapi.yaml`: database and API contracts
- `emails/`: email templates
- `reference-code/`: theme resolution, de-duplication and deep-link logic with test cases

## Links

- Clickable design canvas: https://claude.ai/artifact/9YaucVxV7yZEF5NBJvcdb2
- Developer spec doc: https://claude.ai/artifact/7KMc7VQaV2bSqGrT5W6Bgw

## Data policy

All events are real: the Discover Dearborn magazine (Fall 2026 to Winter 2027) and recurring City of Dearborn events marked "Date TBA" until 2027 dates are confirmed. All people, counts and percentages in designs are placeholders (`[Friend 1]`, `[n]`, `[#]`).
