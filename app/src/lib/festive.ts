/** Dearborn's time zone (as in lib/dates; kept here so this file stands alone). */
const TZ = 'America/Detroit';

/**
 * The seasonal scene shown on Discover when the app opens (components/festive-effect.tsx draws it): what
 * falls, floats, flies or glows, by date in Dearborn. Ramadan and the Eids follow the lunar calendar, so they
 * move about 11 days earlier each year and can share a month with another theme (Ramadan 2027 starts around
 * Feb 8, a week before Valentine's Day): then both show together.
 */
export type Layer =
  | 'snow' // soft flakes with depth, crystals up close
  | 'leaves' // autumn maple and oak leaves tumbling in 3D
  | 'leavesEarly' // late-summer greens turning gold
  | 'leavesHalloween' // deep orange and crimson
  | 'bats'
  | 'petals' // cherry blossom
  | 'hearts' // glossy hearts floating up
  | 'clover' // shamrocks
  | 'sunlight' // warm light leak and drifting bokeh
  | 'butterflies'
  | 'fireworks'
  | 'lights' // string of Christmas bulbs
  | 'moon' // glowing crescent
  | 'lanterns' // Ramadan lanterns swaying on chains
  | 'stars' // golden twinkles
  | 'confetti'; // metallic confetti bursts
export type Festive = { key: string; layers: Layer[] };

/**
 * Approximate start of Ramadan (first fast) and Eid al-Fitr / Eid al-Adha, from the Umm al-Qura calendar.
 * Local mosques announce by moon sighting, so a day either way is normal; adjust here if needed.
 */
const LUNAR: Record<number, { ramadan: string; fitr: string; adha: string }> = {
  2026: { ramadan: '2026-02-18', fitr: '2026-03-20', adha: '2026-05-27' },
  2027: { ramadan: '2027-02-08', fitr: '2027-03-10', adha: '2027-05-16' },
  2028: { ramadan: '2028-01-28', fitr: '2028-02-26', adha: '2028-05-05' },
  2029: { ramadan: '2029-01-16', fitr: '2029-02-14', adha: '2029-04-24' },
  2030: { ramadan: '2030-01-06', fitr: '2030-02-05', adha: '2030-04-13' },
};

/** Days between two YYYY-MM-DD dates (b - a). */
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Month themes, with a few dated ones (the week around the 4th of July, Halloween). */
function monthTheme(m: number, d: number): Festive | null {
  if (m === 1) return { key: 'snow', layers: ['snow'] };
  if (m === 2) return { key: 'love', layers: ['hearts'] };
  if (m === 3) return { key: 'clover', layers: ['clover', 'stars'] };
  if (m === 4) return { key: 'spring', layers: ['petals'] };
  if (m === 5) return { key: 'bloom', layers: ['sunlight', 'petals'] };
  if (m === 6) return { key: 'summer', layers: ['sunlight', 'butterflies'] };
  if (m === 7 && d <= 7) return { key: 'fireworks', layers: ['fireworks'] };
  if (m === 7 || m === 8) return { key: 'summer', layers: ['sunlight', 'butterflies'] };
  if (m === 9) return d >= 22 ? { key: 'fall', layers: ['leaves'] } : { key: 'lateSummer', layers: ['sunlight', 'leavesEarly'] };
  if (m === 10) return d >= 15 ? { key: 'halloween', layers: ['leavesHalloween', 'bats'] } : { key: 'fall', layers: ['leaves'] };
  if (m === 11) return { key: 'fall', layers: ['leaves'] };
  if (m === 12) return { key: 'christmas', layers: ['lights', 'snow'] };
  return null;
}

/** Every theme by name, for the hidden preview switcher (long-press the logo on Discover). */
export const FESTIVE_PREVIEWS: { label: string; theme: Festive }[] = [
  { label: 'Winter snow (Jan)', theme: { key: 'snow', layers: ['snow'] } },
  { label: "Valentine's (Feb)", theme: { key: 'love', layers: ['hearts'] } },
  { label: "St. Patrick's (Mar)", theme: { key: 'clover', layers: ['clover', 'stars'] } },
  { label: 'Spring petals (Apr)', theme: { key: 'spring', layers: ['petals'] } },
  { label: 'Bloom (May)', theme: { key: 'bloom', layers: ['sunlight', 'petals'] } },
  { label: 'Summer (Jun–Aug)', theme: { key: 'summer', layers: ['sunlight', 'butterflies'] } },
  { label: 'Fourth of July', theme: { key: 'fireworks', layers: ['fireworks'] } },
  { label: 'Late summer (early Sep)', theme: { key: 'lateSummer', layers: ['sunlight', 'leavesEarly'] } },
  { label: 'Fall leaves', theme: { key: 'fall', layers: ['leaves'] } },
  { label: 'Halloween', theme: { key: 'halloween', layers: ['leavesHalloween', 'bats'] } },
  { label: 'Christmas', theme: { key: 'christmas', layers: ['lights', 'snow'] } },
  { label: 'Ramadan', theme: { key: 'ramadan', layers: ['moon', 'lanterns', 'stars'] } },
  { label: "Ramadan + Valentine's (2027)", theme: { key: 'ramadan+love', layers: ['moon', 'lanterns', 'stars', 'hearts'] } },
  { label: 'Eid', theme: { key: 'eid', layers: ['moon', 'confetti', 'stars'] } },
];

export function festiveFor(now = new Date()): Festive | null {
  const today = now.toLocaleDateString('en-CA', { timeZone: TZ });
  const [y, m, d] = today.split('-').map(Number);
  const base = monthTheme(m, d);
  const lunar = LUNAR[y];
  if (lunar) {
    // Eid: three days of celebration.
    for (const eid of [lunar.fitr, lunar.adha]) {
      const n = days(eid, today);
      if (n >= 0 && n < 3) return { key: 'eid', layers: ['moon', 'confetti', 'stars'] };
    }
    // Ramadan: from the evening before the first fast until Eid. Sharing a month with another theme, show both
    // (February 2027: lanterns with Valentine's hearts).
    if (days(lunar.ramadan, today) >= -1 && days(today, lunar.fitr) > 0) {
      const ramadan: Layer[] = ['moon', 'lanterns', 'stars'];
      if (base && !base.layers.some((l) => l === 'fireworks' || l === 'lights')) return { key: `ramadan+${base.key}`, layers: [...ramadan, ...base.layers] };
      return { key: 'ramadan', layers: ramadan };
    }
  }
  return base;
}
