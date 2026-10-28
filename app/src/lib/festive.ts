/** Dearborn's time zone (as in lib/dates; kept here so this file stands alone). */
const TZ = 'America/Detroit';

/**
 * The seasonal effect shown on Discover when the app opens (components/festive-effect.tsx): what falls,
 * rises or twinkles, by date in Dearborn. Ramadan and the Eids follow the lunar calendar, so they move
 * about 11 days earlier each year and can share a month with another theme (Ramadan 2027 starts around
 * Feb 7, a week before Valentine's Day): then both show together.
 */
export type Motion = 'fall' | 'fireworks' | 'lights';
/**
 * snow: soft glowing flakes fill the air around the pieces (winter, Christmas).
 * flutter: pieces tumble in 3D as they fall, like leaves, petals and paper hearts.
 */
export type Festive = { key: string; motion: Motion; pieces: string[]; snow?: boolean; flutter?: boolean };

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

const RAMADAN = ['🌙', '⭐', '🏮', '✨'];
const EID = ['🌙', '✨', '🎉', '⭐'];

/** Days between two YYYY-MM-DD dates (b - a). */
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Month themes, with a few dated ones (the week around the 4th of July, Halloween, Valentine's). */
function monthTheme(m: number, d: number): Festive | null {
  if (m === 1) return { key: 'snow', motion: 'fall', pieces: ['❄️', '❅', '❆'], snow: true };
  if (m === 2) return { key: 'love', motion: 'fall', pieces: ['💕', '❤️', '💘', '💗'], flutter: true };
  if (m === 3) return { key: 'clover', motion: 'fall', pieces: ['☘️', '🍀', '☘️'], flutter: true };
  if (m === 4) return { key: 'spring', motion: 'fall', pieces: ['🌸', '🌷', '🌼'], flutter: true };
  if (m === 5) return { key: 'bloom', motion: 'fall', pieces: ['🌷', '🌸', '🦋'], flutter: true };
  if (m === 6) return { key: 'summer', motion: 'fall', pieces: ['☀️', '🌻', '🦋'] };
  if (m === 7 && d <= 7) return { key: 'fireworks', motion: 'fireworks', pieces: [] };
  if (m === 7 || m === 8) return { key: 'summer', motion: 'fall', pieces: ['☀️', '🌻', '🍉'] };
  if (m === 9) return d >= 22 ? { key: 'fall', motion: 'fall', pieces: ['🍂', '🍁', '🍂'], flutter: true } : { key: 'school', motion: 'fall', pieces: ['🍎', '✏️', '📚'] };
  if (m === 10) return d >= 15 ? { key: 'halloween', motion: 'fall', pieces: ['🍂', '🎃', '🍁', '🦇', '🍂'], flutter: true } : { key: 'fall', motion: 'fall', pieces: ['🍂', '🍁', '🍂'], flutter: true };
  if (m === 11) return { key: 'fall', motion: 'fall', pieces: ['🍁', '🍂', '🍁'], flutter: true };
  if (m === 12) return { key: 'christmas', motion: 'lights', pieces: ['❄️', '❅', '❆'], snow: true };
  return null;
}

export function festiveFor(now = new Date()): Festive | null {
  const today = now.toLocaleDateString('en-CA', { timeZone: TZ });
  const [y, m, d] = today.split('-').map(Number);
  const base = monthTheme(m, d);
  const lunar = LUNAR[y];
  if (lunar) {
    // Eid: three days of celebration.
    for (const eid of [lunar.fitr, lunar.adha]) {
      const n = days(eid, today);
      if (n >= 0 && n < 3) return { key: 'eid', motion: 'fall', pieces: EID };
    }
    // Ramadan: from the evening before the first fast until Eid. Sharing a month with another theme, show both
    // (February 2027: crescents and lanterns with Valentine's hearts).
    if (days(lunar.ramadan, today) >= -1 && days(today, lunar.fitr) > 0) {
      if (base && base.motion === 'fall' && base.key !== 'snow') return { key: `ramadan+${base.key}`, motion: 'fall', pieces: [...RAMADAN, ...base.pieces.slice(0, 2)], flutter: base.flutter };
      return { key: 'ramadan', motion: 'fall', pieces: RAMADAN };
    }
  }
  return base;
}
