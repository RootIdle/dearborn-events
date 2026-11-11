// Run: npx tsx --test reference.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveTheme, seasonFor, type Season, type HolidayOverlay, type HolidayTheme } from '../../app/src/shared/resolve-theme.ts';
import { isDuplicate, normalizeTitle } from '../../app/src/shared/dedupe.ts';
import { buildLink, parseLink } from '../../app/src/shared/deep-links.ts';

const seasons: Season[] = JSON.parse(readFileSync(new URL('../../docs/v2-spec/data/seed/seasons.json', import.meta.url), 'utf8'));
const holidays: HolidayOverlay[] = JSON.parse(readFileSync(new URL('../../docs/v2-spec/data/seed/holidays.json', import.meta.url), 'utf8'));
const tokens = JSON.parse(readFileSync(new URL('../../docs/v2-spec/design/tokens.json', import.meta.url), 'utf8'));
const themes: Record<string, HolidayTheme> = Object.fromEntries(
  Object.entries(tokens.holidays as Record<string, any>).map(([k, v]) => [k, { accent: v.accent, accent_text_light: v.accentTextLight, accent_text_dark: v.accentTextDark }]),
);
const r = (d: string, o?: any) => resolveTheme(d, seasons, holidays, themes, o);

test('seasons', () => {
  assert.equal(seasonFor('2026-11-11', seasons).key, 'fall');
  assert.equal(seasonFor('2026-12-21', seasons).key, 'winter');
  assert.equal(seasonFor('2027-01-15', seasons).key, 'winter');
  assert.equal(seasonFor('2027-03-19', seasons).key, 'winter');
  assert.equal(seasonFor('2027-03-20', seasons).key, 'spring');
  assert.equal(seasonFor('2027-06-21', seasons).key, 'summer');
  assert.equal(seasonFor('2027-09-23', seasons).key, 'fall');
});

test('holiday overlays win over the season', () => {
  assert.equal(r('2026-11-11').source, 'season');
  assert.equal(r('2026-11-11').accent, '#FF8A3D');
  assert.equal(r('2026-11-26').holiday, 'thanksgiving');
  assert.equal(r('2026-12-12').holiday, 'christmas');
  assert.equal(r('2026-12-27').holiday, null);       // gap between Christmas and NYE
  assert.equal(r('2026-12-27').season, 'winter');
  assert.equal(r('2026-12-31').holiday, 'nye');
  assert.equal(r('2027-01-01').holiday, 'nye');
  assert.equal(r('2027-02-20').holiday, 'ramadan');
  assert.equal(r('2027-03-11').holiday, 'eid');
  assert.equal(r('2027-04-10').holiday, 'heritage');
  assert.equal(r('2027-07-04').holiday, 'july4');
  assert.equal(r('2027-10-31').holiday, 'halloween');
});

test('small business saturday is a collection only', () => {
  const t = r('2026-11-28');
  assert.equal(t.holiday, null);
  assert.equal(t.source, 'season');
  assert.deepEqual(t.collections, ['small-business-saturday-2026']);
});

test('disabled holiday falls back to season', () => {
  const off = holidays.map(h => (h.key === 'christmas-2026' ? { ...h, enabled: false } : h));
  assert.equal(resolveTheme('2026-12-12', seasons, off, themes).holiday, null);
});

test('manual override wins', () => {
  assert.equal(r('2026-11-11', { active: true, holiday_key: 'christmas-2026' }).holiday, 'christmas');
  assert.equal(r('2026-11-11', { active: true, season_key: 'winter' }).accent, '#8CC8FF');
  assert.equal(r('2026-11-11', { active: false, season_key: 'winter' }).accent, '#FF8A3D');
});

test('dedupe', () => {
  assert.equal(normalizeTitle('Pizza & Bingo (Dearborn Specials)'), 'pizza bingo');
  assert.ok(isDuplicate({ title: 'Santa Under the Stars', start_date: '2026-12-12' }, { title: 'santa under  the stars!', start_date: '2026-12-12' }));
  assert.ok(!isDuplicate({ title: 'Santa Under the Stars', start_date: '2026-12-12' }, { title: 'Santa Under the Stars', start_date: '2026-12-13' }));
  assert.ok(!isDuplicate(
    { title: 'Swim Nights', start_date: '2026-12-02', lat: 42.3223, lng: -83.1763 },
    { title: 'Swim Nights', start_date: '2026-12-02', lat: 42.6, lng: -83.6 },
  ));
});

test('deep links round trip', () => {
  const d = 'pulse.example';
  for (const route of [
    { screen: 'event', id: 'mi-bright-lights' },
    { screen: 'event', id: 'mi-bright-lights', notice: 'changed' },
    { screen: 'plan', id: 'abc-123' },
    { screen: 'post', id: 'p1' },
    { screen: 'collection', key: 'christmas' },
  ] as const) assert.deepEqual(parseLink(d, buildLink(d, route as any)), route);
  assert.equal(parseLink(d, 'https://evil.example/events/x'), null);
  assert.equal(parseLink(d, 'https://pulse.example/events/../../x'), null);
  assert.deepEqual(parseLink(d, 'https://pulse.example/'), { screen: 'home' });
});

import { expandRecurrence } from '../../app/src/shared/recurrence.ts';

test('recurrence: MI Bright Lights runs nightly Nov 13 to Dec 30, 6 to 10 PM', () => {
  const o = expandRecurrence({ rrule: 'FREQ=DAILY;UNTIL=20261230T220000', dtstart_local: '2026-11-13T18:00', end_time_local: '22:00' });
  assert.equal(o.length, 48);
  assert.deepEqual(o[0], { start_local: '2026-11-13T18:00', end_local: '2026-11-13T22:00' });
  assert.equal(o.at(-1)!.start_local, '2026-12-30T18:00');
});

test('recurrence: weekly with an exception date', () => {
  const o = expandRecurrence({ rrule: 'FREQ=WEEKLY;BYDAY=TH;UNTIL=20261217', dtstart_local: '2026-10-29T18:30', exdates: ['2026-11-12'] });
  assert.deepEqual(o.map((x) => x.start_local.slice(0, 10)), ['2026-10-29', '2026-11-05', '2026-11-19', '2026-11-26', '2026-12-03', '2026-12-10', '2026-12-17']);
  assert.equal(o[0].end_local, null);
});

test('recurrence: every other week, two days, by count', () => {
  const o = expandRecurrence({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;COUNT=4', dtstart_local: '2026-11-03T19:00' });
  assert.deepEqual(o.map((x) => x.start_local.slice(0, 10)), ['2026-11-03', '2026-11-05', '2026-11-17', '2026-11-19']);
});

import { isPossibleDuplicate } from '../../app/src/shared/dedupe.ts';

test('possible duplicates are flagged, not matched', () => {
  assert.ok(isPossibleDuplicate({ title: 'Art Daze (Dearborn Specials)', start_date: '2026-11-17' }, { title: 'Dearborn Specials Art Daze', start_date: '2026-11-20' }));
  assert.ok(isPossibleDuplicate({ title: 'MI Bright Lights', start_date: '2026-11-13' }, { title: 'MI Bright Lights Light Fest', start_date: '2026-11-13' }));
  assert.ok(!isPossibleDuplicate({ title: 'MI Bright Lights', start_date: '2026-11-13' }, { title: 'MI Bright Lights Light Fest', start_date: '2026-11-14' }));
  assert.ok(!isPossibleDuplicate({ title: 'Art Daze', start_date: '2026-11-17' }, { title: 'Art Daze', start_date: '2026-12-17' }));
});
