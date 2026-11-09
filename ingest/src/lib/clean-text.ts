import words from 'an-array-of-english-words' with { type: 'json' };

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…',
  eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä',
  reg: '®', trade: '™', copy: '©', bull: '•', middot: '·', deg: '°' };

/** Decodes HTML entities (&amp; &#8217; &rsquo; …); unknown names stay as written. */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/**
 * Removes any HTML a feed left in the text, including tags that only appear once entities are decoded
 * (a feed sending "&lt;em&gt;" instead of "<em>"), and decodes entities. Line-breaking tags become new lines.
 * A "<" not followed by a letter ("Kids <12 free") is left alone.
 */
export function stripMarkup(text: string): string;
export function stripMarkup(text: string | null): string | null;
export function stripMarkup(text: string | null): string | null {
  if (!text) return text;
  let s = text;
  // Up to three passes: each decode can reveal another layer ("&amp;lt;em&amp;gt;" → "&lt;em&gt;" → "<em>").
  for (let pass = 0; pass < 3 && /<\/?[a-z][^>]*>|&(#x?[0-9a-f]+|[a-z]+);/i.test(s); pass++) {
    s = decodeEntities(s.replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|tr)>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, ''));
  }
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Venue websites wrap the description in page furniture. Strip it before it becomes text:
 * The Events Calendar's date line (empty spans around an "@"), its "Add to calendar" export menu,
 * and inline scripts or styles.
 */
export function stripPageFurniture(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<div[^>]*class="[^"]*tribe-events-schedule[\s\S]*?<\/div>/gi, '')
    .replace(/<div[^>]*class="[^"]*tribe-events-c-subscribe-dropdown[\s\S]*$/gi, '');
}

/**
 * Event descriptions keep a small set of formatting, which the app, the share page and the translations all
 * understand: paragraphs (separated by a blank line), bullets (lines starting "- "), **bold**, and line breaks.
 * Lines right under a bullet, without a blank line between, belong to that bullet.
 *
 * This turns a page's HTML into that: paragraphs and headings stay apart, lists become bullets, bold stays bold.
 * Whitespace inside the HTML (including line wraps some sites type into a paragraph) is just a space, as in a
 * browser, so sentences are never broken mid-line.
 */
export function htmlToRichText(html: string): string | null {
  let s = stripPageFurniture(html).replace(/<!--[\s\S]*?-->/g, '');
  // A feed that sends the whole HTML encoded ("&lt;p&gt;…"): decode it once so its tags can be read.
  if (!/<[a-z]/i.test(s) && /&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/\s+/g, ' ')
    .replace(/<h[1-6]\b[^>]*>/gi, '\n\n**')
    .replace(/<\/h[1-6]>/gi, '**\n\n')
    .replace(/<\/?(strong|b)\b[^>]*>/gi, '**')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/?(ul|ol)\b[^>]*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|section|article|blockquote|table|tr|header|footer|figure)\b[^>]*>/gi, '\n\n');
  return tidyFormatting(stripMarkup(s));
}

/** Tidies the formatting: bold that hugs its words, no empty or unmatched bold, no empty bullets, clean spacing. */
export function tidyFormatting(text: string | null): string | null {
  if (!text) return text;
  const lines = text.split('\n').map((raw) => {
    let l = raw.replace(/[ \t]+/g, ' ').trim();
    // "** Folk Art **" → "**Folk Art**", keeping the spaces that separate it from the words around it.
    l = l.replace(/\*\*([^*]*?)\*\*/g, (_, inner: string) => {
      const t = inner.trim();
      if (!t) return inner;
      return `${/^\s/.test(inner) ? ' ' : ''}**${t}**${/\s$/.test(inner) ? ' ' : ''}`;
    });
    // Bold that never closes on its line isn't bold.
    if ((l.match(/\*\*/g) ?? []).length % 2) l = l.replace(/\*\*/g, '');
    l = l.replace(/[ \t]+/g, ' ').trim();
    return /^-\s*$/.test(l) ? '' : l.replace(/^-(?=\S)/, '- ');
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() || null;
}

/** The formatted text as plain sentences, for matching and one-line uses (taglines, highlights, alert bodies). */
export function plainOf(text: string | null): string | null {
  if (!text) return text;
  return text.replace(/\*\*/g, '').replace(/^- /gm, '');
}

// Text that was UTF-8 but got decoded as Windows-1252 somewhere upstream.
const MOJIBAKE: [RegExp, string][] = [
  [/â€™/g, '’'], [/â€˜/g, '‘'], [/â€œ/g, '“'], [/â€\u009d|â€\x9d/g, '”'], [/â€“/g, '–'], [/â€”/g, '–'], [/â€¦/g, '…'],
  [/Ã©/g, 'é'], [/Ã¨/g, 'è'], [/Ã¡/g, 'á'], [/Ã±/g, 'ñ'], [/Ã¶/g, 'ö'], [/Ã¼/g, 'ü'], [/Â /g, ' '], [/Â/g, ''],
];

/**
 * Final tidy for any event text: fixes mis-decoded characters, drops invisible characters and lines that
 * are only symbols (a lone "@", "|", "•"), cuts trailing "Add to calendar / Google Calendar / …" link lists,
 * removes a first line that just repeats the venue, and collapses whitespace.
 */
export function tidyText(input: string | null, repeats: (string | null | undefined)[] = []): string | null {
  if (!input) return null;
  let s = input.normalize('NFC');
  for (const [re, to] of MOJIBAKE) s = s.replace(re, to);
  s = s.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').replace(/\u00A0/g, ' ');
  s = s.replace(/\n\s*Add to calendar[\s\S]*$/i, '');
  // Labels glued to the line before by a feed that dropped the line breaks: "9amLocation: …", "48124Free admission".
  s = s.replace(/([a-z0-9.])(?=(Location|Time|Date|Where|When|Cost|Price|Tickets|Free admission)\b)/g, '$1\n');

  let lines = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim());
  lines = lines.filter((l) => !l || /[\p{L}\p{N}]/u.test(l));
  // A first line that only repeats the venue or host ("Michael A. Guido Theater") is already shown elsewhere.
  const first = lines.findIndex(Boolean);
  if (first >= 0 && repeats.some((r) => r && plainOf(lines[first])!.toLowerCase() === r.toLowerCase())) lines.splice(first, 1);
  // Web leftovers: image and photo credits, and "click here" sentences whose link is gone.
  lines = lines
    .filter((l) => !/^(\*\*)?(image|photo)s?\s+(credits?|courtesy)\b/i.test(l))
    .map((l) => l.replace(/[^.!?\n]*\b(click|tap) here\b[^.!?\n]*[.!?]?\s*/gi, '').trim());

  // A paragraph that only repeats the start of a later one (a summary above the full text) goes.
  const key = (p: string) => plainOf(p)!.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const paras = lines.join('\n').split(/\n{2,}/);
  const kept = paras.filter((p, i) => {
    const k = key(p);
    if (!k) return false;
    // Only real sentences count as repeats; a short line ("Free") may well start a longer one ("Free parking…").
    if (k.length < 40) return true;
    return !paras.some((q, j) => j !== i && (j > i ? key(q).startsWith(k) : key(q) === k));
  });

  const out = tidyFormatting(kept.join('\n\n'));
  return out || null;
}

// A line ending in one of these words is cut mid-sentence ("…Eye Opener presented by").
const OPEN_END = /\b(by|of|with|and|or|the|a|an|for|at|on|in|to|from|featuring|including|plus|our|your|their)$/i;

/**
 * Some venue sites put every piece of a sentence on its own line ("…Eye Opener presented by" /
 * "Howe-Peterson Funeral Home & Cremation Services" / "on Tuesday, November 10"). Joins a line to the next
 * when it stops mid-sentence: it ends with a comma or a word like "by", or the next line starts in lowercase.
 * Headings, labels ("Time: 8am") and lists stay as they are.
 */
export function rejoinWrappedLines(text: string | null): string | null {
  if (!text) return text;
  const lines = text.split('\n');
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      out.push('');
      continue;
    }
    // The last line with text, looking past blank lines.
    let k = out.length - 1;
    while (k >= 0 && !out[k]) k--;
    const prev = k >= 0 ? out[k] : null;
    // Bullets and bold headings are structure, not a sentence someone broke.
    const structure = /^(- |\*\*)/.test(line) || /^\*\*.*\*\*:?$/.test(prev ?? '');
    if (prev && !structure && !/[.!?:]$/.test(prev) && (/,$/.test(prev) || OPEN_END.test(prev) || /^[a-z]/.test(line))) {
      out.splice(k + 1);
      out[k] = `${prev} ${line}`;
      continue;
    }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() || null;
}

// Kept in capitals when an ALL-CAPS title is converted to normal case.
const ACRONYMS = new Set(['DPW', 'DISC', 'DAC', 'HFCL', 'DDA', 'FOLD', 'MI', 'USA', 'US', 'II', 'III', 'IV', 'DJ', 'ID', 'PM', 'AM', 'ACCESS', 'AANM', 'UM', 'HFC', 'YMCA', '5K', '10K']);
const SMALL = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

/**
 * Event titles as people expect to read them: no "(copy)" left by whoever made the listing,
 * single spaces, "ENDS-  TUESDAY" → "Ends - Tuesday", and ALL-CAPS titles in normal case (acronyms stay).
 */
export function tidyTitle(title: string): string {
  let t = title.normalize('NFC').replace(/\u00A0/g, ' ').replace(/\s*\((copy|draft)\)\s*$/i, '');
  t = t.replace(/(\S)-\s+/g, '$1 - ').replace(/\s+/g, ' ').trim();
  if (t === t.toUpperCase() && /[A-Z]{3}/.test(t)) {
    t = t
      .split(' ')
      .map((w, i) => {
        if (ACRONYMS.has(w.replace(/[^A-Z0-9]/g, ''))) return w;
        const lower = w.toLowerCase();
        return i > 0 && SMALL.has(lower) ? lower : lower.replace(/^(\W*)(\w)/, (_, p, c) => p + c.toUpperCase());
      })
      .join(' ');
  }
  // Shouted status words in otherwise normal titles: "The DISC OPEN" → "The DISC Open".
  return t.replace(/\b(OPEN|CLOSED|CANCELL?ED|POSTPONED)\b/g, (w) => w.charAt(0) + w.slice(1).toLowerCase());
}

const DICTIONARY = new Set(words);
// Everyday abbreviations event listings use.
const ABBREVIATIONS = new Set(['toymaker', 'dept', 'info', 'approx', 'appt', 'govt', 'intl', 'mins', 'hrs', 'yrs', 'admin', 'tbd', 'tba', 'rsvp', 'diy']);
// Playful words venues coin on purpose.
const COINED = new Set(['spooktacular', 'ghosties', 'merriment', 'boo-tiful', 'fangtastic']);
const CONTRACTION = /^([a-z]+)[’'](s|re|ll|ve|d|t|m)$/;

/** A word counts as real if it, or a simple base form of it, is in the dictionary. */
function isWord(w: string): boolean {
  if (DICTIONARY.has(w) || ABBREVIATIONS.has(w) || COINED.has(w)) return true;
  const c = w.match(CONTRACTION);
  if (c) return DICTIONARY.has(c[1]) || ['can', 'won', 'don', 'isn', 'aren', 'didn', 'doesn', 'wasn', 'weren', 'couldn', 'shouldn', 'wouldn'].includes(c[1]);
  const bases = [w.replace(/(’s|'s)$/, ''), w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ed$/, ''), w.replace(/d$/, ''), w.replace(/ing$/, ''), w.replace(/ing$/, 'e'), w.replace(/ly$/, '')];
  return bases.some((b) => b.length > 2 && DICTIONARY.has(b));
}

/**
 * Lowercase words that aren't English words, e.g. "rometheus" (a dropped capital P). Capitalized words are
 * skipped since names and places aren't in a dictionary. `allowed` holds words a reviewer has OK'd.
 */
export function suspiciousWords(text: string | null, allowed: Set<string> = new Set()): string[] {
  if (!text) return [];
  const found = new Set<string>();
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@#/.-])([a-z][a-z’']{3,})(?![\p{L}\p{N}@/-])/gu)) {
    const w = m[1].replace(/[’']$/, '');
    if (!isWord(w) && !allowed.has(w)) found.add(w);
  }
  return [...found];
}
