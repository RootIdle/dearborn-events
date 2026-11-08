import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SmoothHeight } from '@/components/smooth-height';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { getLang, intlLocale, t } from '@/i18n';
import { facilityClosure, type FacilityHours } from '@/lib/api';
import { compactWhen, TZ } from '@/lib/dates';

/** Monday first, the way people read a week of opening hours. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Weekday (0 = Sunday), MM-DD and "HH:MM" of a moment, in Dearborn. */
function dearbornDay(d: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, weekday: 'short', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { weekday: WEEKDAY_INDEX[get('weekday')] ?? 0, md: `${get('month')}-${get('day')}`, hm: `${get('hour')}:${get('minute')}` };
}

/** "8 AM", "5:30 PM" (or the Arabic equivalent) from "HH:MM". */
function clock(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const text = new Intl.DateTimeFormat(intlLocale(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
  return text.replace(/[:٫](00|٠٠)(?=\D|$)/, '');
}

/** The open periods on a weekday, after seasonal closures ("closed Sundays May 25 - Aug 31"). */
function periodsOn(hours: FacilityHours, weekday: number, md: string) {
  const seasonal = hours.closed?.some((c) => c.days.includes(weekday) && md >= c.from && md <= c.to);
  return seasonal ? [] : (hours.days[String(weekday)] ?? []);
}

const ranges = (periods: [string, string][]) => periods.map(([a, b]) => `${clock(a)} – ${clock(b)}`).join(', ');

/**
 * Opening hours of the city facility an event is at, for the day of the event: "Wed: 8 AM – 5 PM", or "Closed"
 * when the building is shut that weekday or the city has posted a closure ("Veterans Day (DAC…) CLOSED").
 * Tap for the whole week. Only for facilities with hours from an official page (venues.hours).
 * Hidden when a timed event starts outside opening hours (a 7 PM council meeting, a Saturday-night show):
 * "8 AM – 5 PM" there would read as if the event's building were shut. A posted closure always shows.
 */
export function FacilityHoursCard({ hours, day, allDay }: { hours: FacilityHours; day: string; allDay: boolean }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const when = new Date(day);
  const { weekday, md, hm } = dearbornDay(when);
  const { data: closure } = useAsync(() => (hours.closures ? facilityClosure(when, hours.closures) : Promise.resolve(null)), [day, hours.closures]);
  const periods = closure ? [] : periodsOn(hours, weekday, md);
  const duringHours = periods.some(([a, b]) => hm >= a && hm < b);
  const label = compactWhen(day, true).day;
  const site = (() => {
    try {
      return new URL(hours.source).hostname.replace(/^www\./, '');
    } catch {
      return hours.source;
    }
  })();
  const weekdayName = (d: number) =>
    new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + d))); // Jan 1, 2023 was a Sunday

  if (!allDay && !closure && !duringHours) return null;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.head, { opacity: pressed ? 0.7 : 1 }]}>
        <SymbolView name="clock" tintColor={theme.tint} size={17} />
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText style={styles.label} themeColor="textSecondary">
            {t('hours.title')}
          </ThemedText>
          <ThemedText style={[styles.today, !periods.length && { color: theme.danger }]}>
            {`${label}: ${periods.length ? ranges(periods) : t('hours.closed')}`}
          </ThemedText>
          {closure ? (
            <ThemedText style={styles.sub} themeColor="textSecondary" numberOfLines={2}>
              {closure}
            </ThemedText>
          ) : null}
        </View>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} tintColor={theme.textTertiary} size={13} />
      </Pressable>
      <SmoothHeight>
        {open ? (
          <View style={styles.week}>
            {WEEK.map((d) => {
              const p = hours.days[String(d)] ?? [];
              const isDay = d === weekday;
              return (
                <View key={d} style={styles.row}>
                  <ThemedText style={[styles.day, isDay && styles.bold]}>{weekdayName(d)}</ThemedText>
                  <ThemedText style={[styles.time, isDay && styles.bold]} themeColor={p.length ? 'text' : 'textSecondary'}>
                    {p.length ? ranges(p) : t('hours.closed')}
                  </ThemedText>
                </View>
              );
            })}
            {hours.closed?.map((c) => (
              <ThemedText key={`${c.from}-${c.to}`} style={styles.sub} themeColor="textSecondary">
                {t('hours.seasonal', { days: c.days.map(weekdayName).join(', '), from: monthDay(c.from), to: monthDay(c.to) })}
              </ThemedText>
            ))}
            {hours.note && getLang() === 'en' ? (
              <ThemedText style={styles.sub} themeColor="textSecondary">
                {hours.note}
              </ThemedText>
            ) : null}
            <Pressable onPress={() => WebBrowser.openBrowserAsync(hours.source)} hitSlop={6}>
              <ThemedText style={[styles.sub, { color: theme.tint }]}>{t('hours.from', { site })}</ThemedText>
            </Pressable>
          </View>
        ) : null}
      </SmoothHeight>
    </View>
  );
}

/** "May 25" from "05-25". */
function monthDay(md: string) {
  const [m, d] = md.split('-').map(Number);
  return new Intl.DateTimeFormat(intlLocale(), { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, m - 1, d)));
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  label: { fontSize: 12, lineHeight: 16, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase' },
  today: { fontSize: 16, lineHeight: 21, fontWeight: 600 },
  sub: { fontSize: 13, lineHeight: 18 },
  week: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  day: { fontSize: 15, lineHeight: 20 },
  time: { fontSize: 15, lineHeight: 20 },
  bold: { fontWeight: 700 },
});
