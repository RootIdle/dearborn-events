// Resolves the one active theme for a date. Runs on the server only.
// Order: manual override (if active) > first enabled holiday whose window contains the date > season.
// Dates are calendar dates in America/Detroit (YYYY-MM-DD). Do not pass UTC dates.

export type SeasonKey = 'spring' | 'summer' | 'fall' | 'winter';

export interface Season {
  key: SeasonKey;
  start_md: string; // 'MM-DD'
  end_md: string;   // 'MM-DD' (winter wraps the year end)
  accent: string;
  accent_text_light: string;
  accent_text_dark: string;
}

export interface HolidayOverlay {
  key: string;
  start_date: string; // 'YYYY-MM-DD'
  end_date: string;
  theme_key: string | null; // null = collection only
  enabled: boolean;
  collection_only?: boolean;
  sort_order?: number;
}

export interface HolidayTheme {
  accent: string;
  accent_text_light: string;
  accent_text_dark: string;
}

export interface ThemeOverride {
  active: boolean;
  season_key?: SeasonKey | null;
  holiday_key?: string | null;
}

export interface ResolvedTheme {
  date: string;
  season: SeasonKey;
  holiday: string | null;      // theme key, e.g. 'christmas'
  holiday_key: string | null;  // overlay row key, e.g. 'christmas-2026'
  source: 'override' | 'holiday' | 'season';
  accent: string;
  accent_text_light: string;
  accent_text_dark: string;
  collections: string[];       // collection-only overlays active today
}

const md = (date: string) => date.slice(5, 10);

export function seasonFor(date: string, seasons: Season[]): Season {
  const d = md(date);
  for (const s of seasons) {
    const wraps = s.start_md > s.end_md;
    const inside = wraps ? d >= s.start_md || d <= s.end_md : d >= s.start_md && d <= s.end_md;
    if (inside) return s;
  }
  throw new Error(`No season covers ${date}`);
}

export function resolveTheme(
  date: string,
  seasons: Season[],
  holidays: HolidayOverlay[],
  holidayThemes: Record<string, HolidayTheme>,
  override?: ThemeOverride | null,
): ResolvedTheme {
  const season = seasonFor(date, seasons);
  const inWindow = holidays
    .filter(h => h.enabled && date >= h.start_date && date <= h.end_date)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.start_date.localeCompare(b.start_date));
  const collections = inWindow.filter(h => h.collection_only || !h.theme_key).map(h => h.key);

  const fromSeason = (s: Season, source: ResolvedTheme['source']): ResolvedTheme => ({
    date, season: season.key, holiday: null, holiday_key: null, source,
    accent: s.accent, accent_text_light: s.accent_text_light, accent_text_dark: s.accent_text_dark, collections,
  });

  if (override?.active) {
    if (override.holiday_key) {
      const h = holidays.find(x => x.key === override.holiday_key);
      const t = h?.theme_key ? holidayThemes[h.theme_key] : undefined;
      if (h && t) return { ...fromSeason(season, 'override'), holiday: h.theme_key, holiday_key: h.key, ...t };
    }
    if (override.season_key) {
      const s = seasons.find(x => x.key === override.season_key);
      if (s) return { ...fromSeason(s, 'override'), season: s.key };
    }
  }

  const active = inWindow.find(h => !h.collection_only && h.theme_key && holidayThemes[h.theme_key]);
  if (active) {
    return { ...fromSeason(season, 'holiday'), holiday: active.theme_key, holiday_key: active.key, ...holidayThemes[active.theme_key!] };
  }
  return fromSeason(season, 'season');
}
