# Explore Dearborn brand kit

Use this folder for every visual decision on the Explore Dearborn website. Read `BRAND.md` for the full guidelines.

## Logos (`logos/svg/`, PNG fallbacks in `logos/png/`)
- `explore-dearborn-horizontal.svg`: default logo. Site header, footer on light backgrounds.
- `explore-dearborn-horizontal-reversed.svg`: on `--brand-teal` or dark photos, and in dark mode.
- `explore-dearborn-stacked.svg`: square spaces, hero splash, posters.
- `explore-dearborn-mark.svg`: the pin alone. Avatars, map markers, loading states.
- `explore-dearborn-mark-mono.svg`: one-color uses.
- `explore-dearborn-app-icon.svg`: App Store badge areas, "Get the app" sections.
- `logos/png/og-image-1200x630.png`: default social share image.

Logo rules:
- Use the SVG files as-is with `<img>`. Never redraw, recolor, re-typeset, stretch or add effects.
- The Model T is a transparent cut-out. Don't put anything behind the pin that makes the car hard to read.
- Minimum: horizontal logo 120px wide, mark 24px (prefer 32px+).
- Clear space around the logo equals at least the height of the pin's wheels area (about 1/4 of the pin height).
- Header logo height: 36 to 44px desktop, 32px mobile.

## Favicons (`favicon/`)
Copy everything in `favicon/` to the site's public root and paste `head-snippet.html` into `<head>`.

## Colors, type, spacing (`tokens/`)
- Import `tokens/tokens.css` globally. Use the CSS variables, never hardcoded hex values.
- Tailwind projects: add `tokens/tailwind.preset.js` as a preset (still import tokens.css for the variables).
- `--brand-teal` leads (header, primary buttons, links). `--brand-amber` only for the one thing that should stand out (featured event, today's date) and always with `--ink` text on it, never white.
- Text is `--ink` on `--surface`; secondary text `--ink-muted`; quiet panels `--surface-tint`.
- Font: Outfit only. SemiBold (600) titles, Regular (400) body. Use the `.text-*` classes in tokens.css.
- Spacing steps 8 / 16 / 24 / 40. Radius 8 (chips), 16 (cards, buttons), full (pills).
- Dark mode is built into tokens.css via `prefers-color-scheme` and `[data-theme="dark"]`.

## Voice
Short and plain. Say what, when, where: "Fireworks at Ford Field Park, Sat 9 PM". No hype, no exclamation-mark stacks, no em dashes.
