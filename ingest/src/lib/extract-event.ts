import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { localDate, TZ } from './normalize.js';

export const CATEGORY_SLUGS = [
  'entertainment', 'festivals', 'arts-culture', 'family', 'sports-rec', 'library',
  'seniors', 'community', 'food-help', 'elections', 'city-services', 'government',
] as const;

export const ExtractedEvent = z.object({
  is_event: z.boolean().describe('True only if the post announces a specific upcoming event with a date people can attend.'),
  confidence: z.enum(['high', 'medium', 'low']),
  reason: z.string().describe('One short sentence explaining the decision, e.g. what made this an event or not.'),
  title: z.string().nullable().describe('Short event title in Title Case, no emojis or hashtags.'),
  description: z.string().nullable().describe('2-4 plain sentences for an events app. No hashtags, no emojis, no "link in bio".'),
  starts_at: z.string().nullable().describe('ISO 8601 with the America/Detroit UTC offset, e.g. 2026-11-07T19:00:00-05:00. Midnight local time if all-day.'),
  ends_at: z.string().nullable(),
  all_day: z.boolean(),
  location: z.string().nullable().describe('Venue name and street address if given.'),
  organizer: z.string().nullable(),
  price_text: z.string().nullable().describe('As stated, e.g. "Free", "$10", "$15-25". Null if not mentioned.'),
  is_free: z.boolean().nullable(),
  category: z.enum(CATEGORY_SLUGS),
  in_dearborn_area: z.boolean().describe('Whether the event takes place in or near Dearborn, MI.'),
  title_ar: z.string().nullable().describe('The title in natural Modern Standard Arabic (keep venue/business names as written).'),
  description_ar: z.string().nullable().describe('The description in natural Modern Standard Arabic, same facts, Western digits.'),
});
export type ExtractedEvent = z.infer<typeof ExtractedEvent>;

const SYSTEM = `You read Instagram posts from local businesses and organizations in Dearborn, Michigan and decide whether each one announces an upcoming event, for a local events app.

Count as events: concerts, shows, pop-ups, markets, festivals, classes, workshops, tastings, fundraisers, grand openings, community gatherings, sports events, and similar things with a specific date someone could attend.
Not events: general promotions, menu items, ongoing sales without a date, giveaways, recaps of past events, hiring posts, holiday greetings.

Read both the caption and any text in the flyer image; flyers often hold the date, time and address the caption leaves out.
Resolve relative dates ("this Saturday", "tomorrow") against the post date. If a date has no year, choose the next occurrence on or after the post date.
All times are America/Detroit. Never invent details: use null for anything the post doesn't state.
Also give the title and description in Arabic for the app's Arabic-speaking users. Posts may be written in Arabic, English or both; read either.`;

let client: Anthropic | null = null;

export async function extractEvent(post: {
  account: string;
  defaultVenue: string | null;
  caption: string | null;
  postedAt: string;
  image?: { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' } | null;
}): Promise<ExtractedEvent | null> {
  client ??= new Anthropic();

  const context = [
    `Account: @${post.account}`,
    post.defaultVenue ? `Account's usual venue: ${post.defaultVenue}` : null,
    `Posted: ${new Date(post.postedAt).toISOString()} (local date ${localDate(new Date(post.postedAt))}, timezone ${TZ})`,
    `Today: ${localDate(new Date())}`,
    '',
    'Caption:',
    post.caption?.trim() || '(no caption)',
  ].filter((l) => l !== null).join('\n');

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (post.image) {
    content.push({ type: 'image', source: { type: 'base64', media_type: post.image.mediaType, data: post.image.data } });
  }
  content.push({ type: 'text', text: context });

  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 4096,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(ExtractedEvent) },
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  });

  if (response.stop_reason === 'refusal') {
    console.warn(`    declined by model (${response.stop_details?.category ?? 'unknown'})`);
    return null;
  }
  return response.parsed_output ?? null;
}
