/**
 * The look of every screen (docs/v2-spec/docs/04-design-system.md):
 * 1. Mode: Light, Dark or System (Settings).
 * 2. Season or holiday: resolved by the server for today's Dearborn date (active_theme), never on the device.
 *    Cached, refreshed at local midnight and when the app comes back to the foreground on a new day.
 * 3. Tokens: surfaces and text from the mode, accent from the season or holiday. Text on an accent fill is
 *    always ink; accent used as text is `accentText` for the mode.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, useColorScheme as useSystemScheme } from 'react-native';

import { getLang } from '@/i18n';
import { getAppearance, setAppearance, type AppearancePref } from '@/lib/appearance';
import { supabase } from '@/lib/supabase';
import { tokens, type Mode } from '@/shared/tokens';

export type Localized<T> = { en: T; ar: T };
export type Banner = { eyebrow: string; title: string; headline: string };

/** The server's theme for one Dearborn day (active_theme in SQL). */
export type ServerTheme = {
  date: string;
  season: 'spring' | 'summer' | 'fall' | 'winter';
  season_name: Localized<string>;
  holiday: string | null;
  holiday_key: string | null;
  holiday_name: Localized<string> | null;
  holiday_window: { start: string; end: string; estimated: boolean } | null;
  source: 'override' | 'holiday' | 'season' | 'fallback';
  accent: string;
  accent_text_light: string;
  accent_text_dark: string;
  banner: Partial<Localized<Banner>>;
  stamp_code: string | null;
  /** The collection the Home banner opens (a holiday theme key or the season). */
  collection: string;
  /** Collection-only overlays running today (Small Business Saturday). */
  collections: string[];
};

const CACHE_KEY = 'theme.active.v1';

/** Only used on a first launch with no connection; replaced by the server's theme as soon as it arrives. */
const FALLBACK: ServerTheme = {
  date: '',
  season: 'fall',
  season_name: { en: 'Fall', ar: 'الخريف' },
  holiday: null,
  holiday_key: null,
  holiday_name: null,
  holiday_window: null,
  source: 'fallback',
  accent: tokens.seasons.fall.accent,
  accent_text_light: tokens.seasons.fall.accentTextLight,
  accent_text_dark: tokens.seasons.fall.accentTextDark,
  banner: {},
  stamp_code: null,
  collection: 'fall',
  collections: [],
};

/** Today's date in Dearborn, YYYY-MM-DD. */
export function detroitDate(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Milliseconds until the next midnight in Dearborn (plus a minute, so the server agrees it's a new day). */
function msToDetroitMidnight(now = new Date()): number {
  const hms = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(now)
    .reduce((acc, p) => (p.type === 'hour' ? acc + +p.value * 3600 : p.type === 'minute' ? acc + +p.value * 60 : p.type === 'second' ? acc + +p.value : acc), 0);
  return Math.max(60_000, (86_400 - hms) * 1000 + 60_000);
}

export type Palette = ReturnType<typeof buildPalette>;

function buildPalette(mode: Mode, theme: ServerTheme) {
  const m = tokens.modes[mode];
  const dark = mode === 'dark';
  const accentText = dark ? theme.accent_text_dark : theme.accent_text_light;
  return {
    mode,
    dark,
    ...m,
    accent: theme.accent,
    accentText,
    /** Any text or icon on an accent fill, in both modes. */
    onAccent: tokens.inkOnAccent,
    ink: tokens.inkOnAccent,
    /** The inverted fill for selected chips and the primary neutral button. */
    activeBg: m.text,
    activeText: m.bg,
    danger: dark ? '#FF8A80' : '#B3261E',
    live: dark ? '#FF6B57' : '#D93A1F',
    overlay: dark ? 'rgba(0,0,0,0.55)' : 'rgba(11,16,32,0.35)',
    shadow: '#0B1020',

    // Names used by screens written before v2. Same tokens, older names.
    background: m.bg,
    surface: m.card,
    backgroundElement: m.chip,
    backgroundSelected: m.line2,
    textSecondary: m.muted,
    textTertiary: m.nav,
    border: m.line,
    tint: accentText,
    tintSoft: m.chip,
    onTint: tokens.inkOnAccent,
    logo: m.text,
    success: m.teal,
  };
}

type ThemeContextValue = {
  palette: Palette;
  theme: ServerTheme;
  pref: AppearancePref;
  setPref: (p: AppearancePref) => void;
  refresh: () => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useSystemScheme();
  const [pref, setPrefState] = useState<AppearancePref>('system');
  const [theme, setTheme] = useState<ServerTheme>(FALLBACK);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('active_theme');
    if (error || !data) return;
    setTheme(data as ServerTheme);
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data)).catch(() => {});
  }, []);

  useEffect(() => {
    // Re-apply a saved Light or Dark choice to iOS too, so the keyboard, alerts and share sheets match the app.
    getAppearance().then((pref) => {
      setPrefState(pref);
      if (pref !== 'system') setAppearance(pref);
    });
    AsyncStorage.getItem(CACHE_KEY)
      .then((raw) => raw && setTheme((t) => (t.source === 'fallback' ? (JSON.parse(raw) as ServerTheme) : t)))
      .catch(() => {})
      .finally(refresh);
  }, [refresh]);

  // A new Dearborn day: midnight while open, or coming back to the app on a later day.
  useEffect(() => {
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => refresh().finally(schedule), msToDetroitMidnight());
    };
    schedule();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && theme.date !== detroitDate()) refresh();
      if (s === 'active') schedule();
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh, theme.date]);

  const setPref = useCallback((p: AppearancePref) => {
    setPrefState(p);
    setAppearance(p);
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) supabase.rpc('set_my_preferences', { p: { theme_pref: p } }).then(() => {});
    });
  }, []);

  const mode: Mode = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  const value = useMemo(() => ({ palette: buildPalette(mode, theme), theme, pref, setPref, refresh }), [mode, theme, pref, setPref, refresh]);
  return <ThemeContext value={value}>{children}</ThemeContext>;
}

function useCtx(): ThemeContextValue {
  const ctx = use(ThemeContext);
  if (!ctx) throw new Error('ThemeProvider is missing');
  return ctx;
}

/** The colors for the current mode and season or holiday. */
export function useTheme(): Palette {
  return useCtx().palette;
}

/** Today's season or holiday, as the server resolved it, plus the appearance setting. */
export function useSeason() {
  const { theme, pref, setPref, refresh } = useCtx();
  return { theme, pref, setPref, refresh };
}

/** The banner copy in the current language. */
export function bannerText(theme: ServerTheme): Banner | null {
  const lang = getLang();
  return theme.banner?.[lang] ?? theme.banner?.en ?? null;
}
