/**
 * How Explore Dearborn talks in notifications: short, warm and fun, for every age (kids, parents, grandparents).
 * Friendly emoji, no scares, no gore, nothing about drinking, and no pressure beyond "they go fast".
 */

// The first match wins; checked against the event's title and description.
const THEMES: [RegExp, string][] = [
  // (Not "costume": mummers and carolers wear costumes in December too.)
  [/\bhallowe.?en\b|\btrunk[- ]or[- ]treat\b|\bpumpkin/i, '🎃'],
  [/\bthanksgiving\b/i, '🦃'],
  [/\bhanukkah\b/i, '🕎'],
  [/\bramadan\b|\biftar\b|\beid\b/i, '🌙'],
  [/\bchristmas\b|\bsanta\b|\byuletide\b|\bholiday nights\b|\bfestival of trees\b|\bnutcracker\b|\bcarol|\btree lighting\b|\bholiday\b/i, '🎄'],
  [/\bnew year|\bfireworks\b|\bfourth of july\b|\bindependence day\b/i, '🎆'],
  [/\bvalentine/i, '💝'],
  [/\beaster\b|\begg hunt\b|\bspring\b/i, '🌷'],
  [/\bsummer\b|\bcamp\b|\bpool\b|\bbeach\b/i, '☀️'],
  [/\bwinter\b|\bskat(e|ing)\b|\bsnow/i, '❄️'],
  [/\bconcert\b|\bsymphony\b|\bband\b|\bchoir\b|\bchorus\b|\bmusic\b/i, '🎶'],
  [/\bmarket\b|\bbazaar\b/i, '🛍️'],
];

export function emojiFor(title: string, description: string | null = null): string {
  const text = `${title} ${description ?? ''}`;
  return THEMES.find(([re]) => re.test(title))?.[1] ?? THEMES.find(([re]) => re.test(text))?.[1] ?? '🎟️';
}

/** Keeps a title short enough for a notification line, cutting at a word. */
export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : cut.length).trim()}…`;
}
