/**
 * "What to expect": short facts an event's own description states, as codes the app shows in English or
 * Arabic ("registration" → "Registration required"). Each one needs the description to say it; nothing is
 * inferred from the category or added by us. The app adds the price and the length from the listing itself.
 */

type Rule = { code: string | ((m: RegExpMatchArray) => string); re: RegExp; members?: boolean };

// Practical things first, then who it's for, then what's there.
const RULES: Rule[] = [
  { code: 'registration', re: /\b(registration (is )?required|advance registration|must (pre-?)?register|pre-?registration|register (in advance|online|ahead))\b/i },
  { code: 'free_ticket', re: /\bfree\b[^.]{0,80}\btickets? (are |is )?(required|needed)\b|\brequire[sd]? a (free )?ticket\b/i },
  { code: 'reservations', re: /\breservations? (are |is )?(required|recommended|needed)\b/i },
  { code: 'limited', re: /\b(limited (seating|capacity|space|spots)|space is limited|seating is limited)\b/i },
  // The one fact that is about members: "Free admission for Chamber members".
  { code: 'members_free', re: /\bfree admission (for|to) (chamber |museum )?members\b/i, members: true },
  { code: (m) => `ages:${m[1]}-${m[3]}`, re: /\bages? (\d{1,2})\s*(–|-|to)\s*(\d{1,2})\b/i },
  { code: 'all_ages', re: /\b(all ages|audiences of all ages|listeners of every age|every age)\b/i },
  { code: 'family', re: /\b(family[- ]friendly|for the (whole|entire) family|families and kids|kids and families)\b/i },
  // Lowercase only: "Supper with Santa" or "Fairy Tale Feast" is an event's name, not a meal being served.
  { code: (m) => `meal:${m[1]}`, re: /\b(dinner|supper|lunch|breakfast|brunch|feast)\b/ },
  { code: 'refreshments', re: /\b(refreshments|light snacks|snacks (will be )?(provided|served))\b/i },
  { code: 'coffee', re: /\bcoffee\b/i },
  { code: 'live_music', re: /\blive (music|band|orchestra|accompaniment|jazz|performances?)\b/i },
  { code: 'qa', re: /\bq\s?&\s?a\b/i },
  { code: 'signing', re: /\bbook signing\b/i },
  { code: 'networking', re: /\b(networking|connect with local businesses|meaningful connections)\b/i },
  { code: 'vendors', re: /\b(vendors|marketplace)\b/i },
  { code: 'costumes', re: /\b(in costumes?|costumes (are )?(welcome|encouraged))\b/i },
  { code: 'own_tab', re: /\b(responsible for their own tabs?|own tab)\b/i },
  // "Standard parking is free for members; $10 for the public": the public price is the fact.
  { code: (m) => `parking:${m[1]}`, re: /\bparking\b[^.]{0,60}?\$(\d+)\s*for the public\b/i, members: true },
  { code: 'free_parking', re: /\b(free parking|parking is free)\b/i },
  { code: 'accessible', re: /\b(wheelchair[- ]accessible|accessible seating)\b/i },
];

const MAX = 4;

/** Sentences, so a fact is read in its own context. */
const sentencesOf = (text: string) => text.split(/\n+|(?<=[.!?;])\s+/).filter(Boolean);

export function highlights(description: string | null): string[] {
  if (!description) return [];
  const all = sentencesOf(description);
  // Membership pitches ("free parking and other perks", "parking is free for members") describe a
  // membership, not the event: their sentences only count for the rules about members.
  // ("band members" is about the band, so only membership wording counts.)
  const general = all.filter((x) => !/\bmembership\b|\b(for|to) (chamber |museum )?members\b|\bmembers (save|get|receive|enjoy|only)\b|\bfree general admission\b|\bdiscounts on (dining|shopping)\b|\bperks\b/i.test(x));
  const out: string[] = [];
  for (const r of RULES) {
    let m: RegExpMatchArray | null = null;
    for (const x of r.members ? all : general) if ((m = x.match(r.re))) break;
    if (!m) continue;
    const code = typeof r.code === 'string' ? r.code : r.code(m);
    // One meal is enough; "All ages" says nothing extra next to an age range; one parking fact.
    if (code.startsWith('meal:') && out.some((c) => c.startsWith('meal:'))) continue;
    if (code === 'all_ages' && out.some((c) => c.startsWith('ages:'))) continue;
    if (code === 'free_parking' && out.some((c) => c.startsWith('parking:'))) continue;
    if (!out.includes(code)) out.push(code);
    if (out.length === MAX) break;
  }
  return out;
}
