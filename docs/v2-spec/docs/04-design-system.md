# 04. Design system

Machine-readable tokens: `design/tokens.json`. Load them into one theme provider shared by the app (React Native) and the console (Next.js, CSS variables).

## How a screen gets its colors
1. Mode: Light, Dark or System (user setting).
2. Theme key: from `GET /v1/theme/active` (see `reference-code/resolveTheme.ts`). Holiday overlay if active, else the season.
3. Tokens: `modes[mode]` for surfaces and text, plus `accent` and `accentText` from the season or holiday row (`accentTextLight` in light mode, `accentTextDark` in dark mode).

| Token | Use |
| --- | --- |
| `accent` | Fills: primary buttons, rank badges, active chips, progress, banner art |
| `accentText` | Accent-colored text and icons on surfaces (tab label, links, small labels) |
| `inkOnAccent` #0B1020 | Any text or icon on an accent fill, in both modes |
| `bg`, `card`, `chip`, `line`, `line2` | Surfaces and dividers |
| `text`, `soft`, `muted`, `nav` | Text hierarchy and inactive tab icons |
| `teal`, `pink` | Fixed secondary signals (friends going, live) that do not change with season |

Light mode accent text values were picked to meet WCAG AA (4.5:1) on `card` and `bg`. Do not use `accent` for text in light mode.

## Type
- English: Inter for body and UI, Space Grotesk for display numbers and headings.
- Arabic: IBM Plex Sans Arabic everywhere, line height x1.1.
- Support Dynamic Type / font scaling up to 200% without clipping.

## Seasonal and holiday art
Each season and holiday has a motif (leaves, snowflakes, lanterns and crescent, string lights, fireworks, pumpkins). The SVG motifs are inside the design boards (`Main.dc.html`, `HolidayBanner.dc.html`). Rebuild them as components; mirror side-anchored motifs with `scaleX(-1)` in RTL. Motifs are decorative: hide them from screen readers and respect Reduce Motion.

## Components to build first
Event card (small, wide, hero), rank badge, friend avatar stack with "+[n]", Going button (3 states), chip, pill ("Date TBA", "Live", "Changed", "Cancelled"), banner, bottom sheet, tab bar, skeleton, empty state, toast, vote bar, stamp, KPI tile, data table (console), form fields with EN/AR pairs.

## Writing style
Short, human, local. No em dashes. Dates like "Sat, Dec 12 · 5 to 8:30 PM". Arabic uses Arabic month names and Western digits.
