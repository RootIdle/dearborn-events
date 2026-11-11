import { dedupeHash, detroitWallTimeToUtc } from '../lib/normalize.js';
import type { NormalizedEvent } from './ical.js';

/**
 * Events from the city's own magazine, "Discover Dearborn" (Fall 2026 – Winter 2027, third issue), that the city
 * calendar doesn't list. Entered by hand, exactly as printed; the next issue replaces this list.
 * Same-name dates become one listing with all its dates (lib/series.ts).
 */
const CENTER = 'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126';
const CAMP = 'Camp Dearborn, 1700 General Motors Rd, Milford, MI 48380';
const MYSTIC = 'Mystic Creek Clubhouse, 1 Champions Circle, Milford, MI 48380';
const SPECIALS =
  'Part of Dearborn Specials, the city’s program for adults with disabilities and their loved ones, run by Dearborn Parks & Recreation for over three decades. Register at least 48 hours ahead at dearborn.gov/specials or 313-943-2356. The schedule is subject to change.';

type Entry = {
  title: string;
  dates: [number, number, number][];
  start?: [number, number];
  end?: [number, number];
  location: string;
  category: string;
  url: string;
  description: string;
};

const ENTRIES: Entry[] = [
  {
    title: 'Santa Under the Stars at MI Bright Lights',
    dates: [[2026, 12, 12]],
    start: [17, 0],
    end: [20, 30],
    location: CAMP,
    category: 'family',
    url: 'https://www.campdearborn.com',
    description:
      'Stop by and see Santa during your MI Bright Lights experience and enjoy complimentary milk and cookies. Photos with Santa, taken by a professional photographer, will be available for purchase.',
  },
  {
    title: 'Magical Mystic',
    dates: [[2026, 12, 5], [2026, 12, 19]],
    location: MYSTIC,
    category: 'family',
    url: 'https://www.campdearborn.com',
    description:
      'Kids of all ages are invited to Mystic Creek’s Clubhouse to celebrate the holidays: a photo with Santa, a special holiday movie, holiday arts & crafts, sledding down nearby Bunny Hill, s’mores around the campfire and iconic holiday characters. Parents can shop local holiday vendors on site and visit the Pro Shop.',
  },
  {
    title: 'Dearborn Specials Swim Night',
    // Wednesdays Oct 28 – Dec 16 (no session Nov 11 or 25) and Jan 13 – Feb 17.
    dates: [[2026, 11, 18], [2026, 12, 2], [2026, 12, 9], [2026, 12, 16], [2027, 1, 13], [2027, 1, 20], [2027, 1, 27], [2027, 2, 3], [2027, 2, 10], [2027, 2, 17]],
    start: [18, 0],
    location: CENTER,
    category: 'community',
    url: 'https://dearborn.gov/specials',
    description: `Swim night at The Center Pool. Residents $35, non-residents $40.\n\n${SPECIALS}`,
  },
  {
    title: 'Dearborn Specials Gym Night',
    // Thursdays Oct 29 – Dec 17 (no session Nov 12; The Center is closed on Thanksgiving) and Jan 14 – Feb 18.
    dates: [[2026, 11, 19], [2026, 12, 3], [2026, 12, 10], [2026, 12, 17], [2027, 1, 14], [2027, 1, 21], [2027, 1, 28], [2027, 2, 4], [2027, 2, 11], [2027, 2, 18]],
    start: [18, 30],
    location: CENTER,
    category: 'community',
    url: 'https://dearborn.gov/specials',
    description: `Gym night in The Center Gym. Residents $35, non-residents $40.\n\n${SPECIALS}`,
  },
  {
    title: 'Senior Commission Meeting',
    dates: [[2026, 11, 16], [2027, 1, 25], [2027, 2, 22]],
    start: [13, 0],
    location: CENTER,
    category: 'government',
    url: 'https://dearborn.gov/seniors',
    description:
      'The Senior Commission is the bridge between Dearborn’s senior citizens and city leadership, promoting the health, dignity, independence and well-being of Dearborn’s seniors. The public is invited to attend.',
  },
];

export function magazineEvents(window: { from: Date; to: Date }): NormalizedEvent[] {
  const out: NormalizedEvent[] = [];
  for (const e of ENTRIES) {
    for (const [y, m, d] of e.dates) {
      const allDay = !e.start;
      const startsAt = allDay ? detroitWallTimeToUtc(y, m, d) : detroitWallTimeToUtc(y, m, d, e.start![0], e.start![1]);
      const endsAt = allDay ? detroitWallTimeToUtc(y, m, d + 1) : e.end ? detroitWallTimeToUtc(y, m, d, e.end[0], e.end[1]) : null;
      if ((endsAt ?? startsAt) <= window.from || startsAt >= window.to) continue;
      out.push({
        external_uid: `${y}-${m}-${d}-${e.title}`,
        title: e.title,
        description: e.description,
        starts_at: startsAt,
        ends_at: endsAt,
        all_day: allDay,
        location_text: e.location,
        category_slug: e.category,
        url: e.url,
        status: 'scheduled',
        dedupe_hash: dedupeHash(e.title, startsAt, e.location),
      });
    }
  }
  return out;
}
