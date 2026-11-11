// The server resolves the theme in SQL (active_theme); the reference resolver is TypeScript. They must agree on
// every day. Runs against the database in .env (skipped without one): npx tsx --env-file=.env --test test/theme-parity.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

import { resolveTheme, type HolidayOverlay, type HolidayTheme, type Season } from '../../app/src/shared/resolve-theme.ts';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

test('SQL active_theme matches resolveTheme for every day from Nov 2026 to Dec 2027', { skip: !url || !key }, async () => {
  const db = createClient(url!, key!, { auth: { persistSession: false } });
  const [s, h, t] = await Promise.all([
    db.from('seasons').select('key, start_md, end_md, accent, accent_text_light, accent_text_dark'),
    db.from('holiday_overlays').select('key, start_date, end_date, theme_key, enabled, collection_only, sort_order'),
    db.from('holiday_themes').select('key, accent, accent_text_light, accent_text_dark'),
  ]);
  assert.ifError(s.error ?? h.error ?? t.error);
  const themes: Record<string, HolidayTheme> = Object.fromEntries(t.data!.map((x) => [x.key, x]));
  const day = new Date(Date.UTC(2026, 10, 1));
  const end = new Date(Date.UTC(2027, 11, 31));
  for (; day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    const d = day.toISOString().slice(0, 10);
    const want = resolveTheme(d, s.data as Season[], h.data as HolidayOverlay[], themes);
    const { data: got, error } = await db.rpc('active_theme', { p_date: d });
    assert.ifError(error);
    assert.deepEqual(
      [got.season, got.holiday, got.holiday_key, got.source, got.accent, got.collections],
      [want.season, want.holiday, want.holiday_key, want.source, want.accent, want.collections],
      d,
    );
  }
});
