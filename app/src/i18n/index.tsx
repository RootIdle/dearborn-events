import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getLocales } from 'expo-localization';
import * as Updates from 'expo-updates';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DevSettings, I18nManager, Platform, View } from 'react-native';

import { ar } from './ar';
import { en } from './en';

export type Lang = 'en' | 'ar';

/** Plural forms: English uses one/other; Arabic uses all six. */
export type Plural = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };

type DeepDictionary<T> = { [K in keyof T]: T[K] extends string ? string : T[K] extends { other: string } ? Plural : DeepDictionary<T[K]> };
export type Dictionary = DeepDictionary<typeof en>;

const DICTS: Record<Lang, Dictionary> = { en, ar };
const STORAGE_KEY = 'language';

// ---------------------------------------------------------------------------
// Current language (module-level so plain functions like date formatters can read it).
// The whole app re-mounts when it changes, so nothing holds a stale value.
// ---------------------------------------------------------------------------

let current: Lang = 'en';

export function getLang(): Lang {
  return current;
}

/** BCP-47 tag for Intl. Arabic uses Western digits (1, 2, 3), which reads best alongside English venue names. */
export function intlLocale(lang: Lang = current): string {
  return lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
}

function pluralCategory(lang: Lang, n: number): keyof Plural {
  if (lang === 'ar') {
    if (n === 0) return 'zero';
    if (n === 1) return 'one';
    if (n === 2) return 'two';
    const mod = n % 100;
    if (mod >= 3 && mod <= 10) return 'few';
    if (mod >= 11 && mod <= 99) return 'many';
    return 'other';
  }
  return n === 1 ? 'one' : 'other';
}

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string | { other: string } ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type TKey = Leaves<typeof en>;

/** Translate a key like 'event.imGoing'. Plural entries pick a form from `vars.count`. */
export function t(key: TKey, vars: Record<string, string | number> = {}): string {
  const lookup = (dict: Dictionary) => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], dict);
  let value = lookup(DICTS[current]) ?? lookup(en);
  if (value && typeof value === 'object') {
    const forms = value as Plural;
    const n = Number(vars.count ?? 0);
    value = forms[pluralCategory(current, n)] ?? forms.other;
  }
  return String(value ?? key).replace(/\{(\w+)\}/g, (_, name) => (name in vars ? String(vars[name]) : `{${name}}`));
}

/** Translated category name by slug, falling back to the database name. */
export function categoryName(category: { slug: string; name: string } | null | undefined): string {
  if (!category) return '';
  const names = DICTS[current].categories as Record<string, string>;
  return names[category.slug] ?? category.name;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

type I18nContextValue = { lang: Lang; isRTL: boolean; setLang: (lang: Lang) => void };
const I18nContext = createContext<I18nContextValue>({ lang: 'en', isRTL: false, setLang: () => {} });

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

function deviceLang(): Lang {
  return getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
}

/**
 * Native RTL (tab bar order, back-swipe direction, system controls) needs a restart, and Expo Go ignores it.
 * In a real build we flip it and reload once; the JS layout below is already mirrored either way.
 */
async function syncNativeDirection(lang: Lang) {
  const rtl = lang === 'ar';
  if (isExpoGo || Platform.OS === 'web' || I18nManager.isRTL === rtl) return;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  try {
    await Updates.reloadAsync();
  } catch {
    if (__DEV__) DevSettings.reload();
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then((saved) => {
        const initial: Lang = saved === 'ar' || saved === 'en' ? saved : deviceLang();
        current = initial;
        setLangState(initial);
        syncNativeDirection(initial);
      });
  }, []);

  const setLang = useCallback((next: Lang) => {
    current = next;
    setLangState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    syncNativeDirection(next);
  }, []);

  const value = useMemo(() => ({ lang: lang ?? 'en', isRTL: lang === 'ar', setLang }), [lang, setLang]);

  // Hold rendering until the saved language is known, so the app never flashes in the wrong language.
  if (!lang) return null;

  return (
    <I18nContext value={value}>
      {/* `direction` mirrors every layout below it (rows, start/end, margins); `key` re-mounts on change. */}
      <View key={lang} style={{ flex: 1, direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
        {children}
      </View>
    </I18nContext>
  );
}

/**
 * Horizontal scrollers under JS-only RTL (Expo Go) would open scrolled to their last item, so there
 * they keep LTR scrolling with RTL content. Real builds flip natively and need neither.
 */
export function hScrollStyles(): { scroller?: { direction: 'ltr' }; item?: { direction: 'rtl' } } {
  return current === 'ar' && !I18nManager.isRTL ? { scroller: { direction: 'ltr' }, item: { direction: 'rtl' } } : {};
}

export function useI18n() {
  return use(I18nContext);
}
