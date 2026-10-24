/**
 * The one line under an event on Discover, taken word for word from the event's own description: never
 * written by us. It's the first descriptive sentence (or the clean start of one) that fits on one line; if
 * nothing in the description fits, there's no line at all rather than a made-up one.
 */

/** One line on a phone card at the app's text size (about 42 characters, whole words). */
export const TAGLINE_MAX = 42;

// Logistics and calls to action, not a description of the event.
const BOILERPLATE = /^(join us|join the|don.?t miss|we hope|we.?d love|interested in|please|tickets?\b|registration|register|rsvp|free admission for|guests?\b|admission\b|doors\b|parking|time\s*:|dates?\s*:|location\s*:|where\s*:|when\s*:|cost\s*:|price\s*:|call\b|visit\b|for more|click|learn more|follow|email|questions|note\s*:|all ages|ages\b|presented by|sponsored by|not a member|members?\b|more information|coming soon|save the date|see you)/i;
const LOGISTICS = /\d{1,2}(:\d{2})?\s*(a\.?m|p\.?m)\b|https?:|www\.|@|\b\d{3}[-.)\s]\d{3}|\$\d|\b(street|st\.|ave\b|avenue|blvd|road|rd\.)\b/i;
// Dates belong to the date line, not the description line.
const DATE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b20\d{2}\b/i;
// Openings that need the rest of their sentence ("As the lanterns glow…", "In commemoration of…").
const INTRO = /^(as|when|while|if|once|during|in|on|from|since|because|to|after|before|at|through|throughout|until|by)\b/i;
// Where a long sentence can be cut and still read as complete.
const BREAKS = [' with ', ' featuring ', ' – ', ' — ', ' - ', ': '];
const DANGLING = /\b(a|an|the|and|or|of|to|for|with|at|in|on|by|your|our|this|that|is|are)$/i;

const words = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[\s"“”'‘’•*–-]+|[\s"“”'‘’,;:–-]+$/g, '').trim();
}

/** A name or heading, not a sentence: every word after the first is capitalized ("Dearborn Public Libraries"). */
function isName(s: string): boolean {
  const rest = s.split(/\s+/).slice(1).filter((w) => /^[A-Za-z’'&-]{3,}/.test(w));
  return rest.length > 0 && rest.every((w) => /^[A-Z]/.test(w));
}

/** A shorter, still-complete start of a long sentence, or null. */
function trim(sentence: string, max: number): string | null {
  for (const cut of BREAKS) {
    let at = sentence.lastIndexOf(cut, max);
    while (at > 0) {
      const head = clean(sentence.slice(0, at));
      if (head.length >= 18 && head.length <= max && !DANGLING.test(head)) return head;
      at = sentence.lastIndexOf(cut, at - 1);
    }
  }
  return null;
}

/** Sentences of a description, with lines that wrap mid-sentence joined back up. */
function sentencesOf(description: string): string[] {
  const text = description.replace(/([^.!?:\n])[ \t]*\n+[ \t]*(?=[a-z])/g, '$1 ');
  return text
    .split(/\n+/)
    // Sentence ends, but not after "Op." / "No." / "St." or an initial.
    .flatMap((line) => line.split(/(?<!\b(?:Op|No|St|Dr|Mr|Mrs|Ms|Jr|Sr|vs|Ave|[A-Z]))(?<=[.!?])\s+/))
    .map(clean)
    .filter(Boolean);
}

export function tagline(description: string | null, title: string, place: string | null = null, max = TAGLINE_MAX): string | null {
  if (!description) return null;
  const titleWords = new Set(words(title));
  const placeName = (place ?? '').split(',')[0].trim().toLowerCase();

  // Only the opening of the description describes the event; later sentences are fine print
  // ("Limit of 25 tickets per member"), so only the first two real sentences are candidates.
  let lead = 0;
  for (const s of sentencesOf(description)) {
    // Headings, names, the venue line and the title again come before the description: skip, don't count.
    if (/^[(\[]/.test(s) || isName(s)) continue;
    if (placeName && s.toLowerCase().startsWith(placeName)) continue;
    const w = words(s);
    if (w.length < 3 || w.filter((x) => titleWords.has(x)).length / w.length > 0.7) continue;
    if (++lead > 2) break;
    if (BOILERPLATE.test(s) || LOGISTICS.test(s) || DATE.test(s) || INTRO.test(s) || /^[a-z0-9]/.test(s)) continue;
    const line = s.length <= max ? s : trim(s, max);
    if (!line || words(line).length < 3 || isName(line)) continue;
    return line;
  }
  return null;
}

/**
 * Sponsor credits aren't event details: "…Eye Opener presented by" / "Howe-Peterson Funeral Home" /
 * "on Tuesday" becomes "…Eye Opener" / "on Tuesday". Credits written into a sentence ("free thanks to the
 * DTE Foundation") stay, since they explain something about the event.
 */
export function stripSponsorCredits(text: string | null): string | null {
  if (!text) return text;
  const CREDIT_END = /\s*\b(presented|sponsored|brought to you) by:?\s*$/i;
  const lines = text.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // A line that is only a credit: "Presented by Howe-Peterson Funeral Home".
    if (/^\s*(presented|sponsored|brought to you) by\b/i.test(line) && line.trim().split(/\s+/).length <= 10) continue;
    // A credit that ends a line, with the sponsor's name on the next non-empty line.
    if (CREDIT_END.test(line)) {
      const kept = line.replace(CREDIT_END, '');
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && lines[j].trim().length <= 80 && !/[.!?]$/.test(lines[j].trim())) i = j;
      // Left with just a label ("Chamber Eye Opener Series"): drop it too.
      if (kept.trim().split(/\s+/).length > 4 || /[.!?]$/.test(kept.trim())) out.push(kept);
      continue;
    }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() || null;
}
