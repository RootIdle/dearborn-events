/**
 * Translates upcoming event titles/descriptions into Arabic with Claude.
 * Only events whose English text changed since the last translation are sent.
 *
 *   npm run translate
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const BATCH = 20;
const MAX_PER_RUN = 400;

const Translations = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title_ar: z.string(),
      description_ar: z.string().nullable(),
      tagline_ar: z.string().nullable(),
    }),
  ),
});

const SYSTEM = `You translate local event listings for Dearborn, Michigan into Arabic for an events app used by Dearborn's Arabic-speaking community (largely Lebanese, Yemeni and Iraqi families).

Write clear Modern Standard Arabic that reads naturally to everyday readers — short, friendly, not stiff or bureaucratic.
- Translate meaning, not word for word. Titles stay short like titles.
- City bodies get their usual Arabic names (City Council → مجلس المدينة, Planning Commission → لجنة التخطيط, Zoning Board of Appeals → مجلس استئناف تقسيم المناطق).
- Keep proper names of venues, businesses, organizations and people in their original form unless they have a well-known Arabic name.
- Keep numbers, times, addresses, phone numbers and URLs exactly as written, with Western digits.
- The tagline is the one line under the event in the feed: translate it as a short line, under 45 characters.
- Never add or drop information. If a description or tagline is null, return null.
Return one item per input id.`;

/** Must match the md5 the database trigger computes for Instagram events. */
export function translationSource(title: string, description: string | null): string {
  return createHash('md5').update(`${title}|${description ?? ''}`).digest('hex');
}

async function main() {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const client = new Anthropic();

  const { data, error } = await db
    .from('events')
    .select('id, title, description, tagline, tagline_ar, translation_source')
    .gte('starts_at', new Date(Date.now() - 86_400_000).toISOString())
    .order('starts_at')
    .limit(2000);
  if (error) throw error;

  // Changed text, or a tagline that hasn't been translated yet.
  const todo = data.filter((e) => e.translation_source !== translationSource(e.title, e.description) || (e.tagline && !e.tagline_ar)).slice(0, MAX_PER_RUN);
  console.log(`${todo.length} events need Arabic (of ${data.length} upcoming)`);

  let done = 0;
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const input = batch.map((e) => ({ id: e.id, title: e.title, description: e.description, tagline: e.tagline }));

    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Translations) },
      system: SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify(input) }],
    });

    if (response.stop_reason === 'refusal' || !response.parsed_output) {
      console.warn(`  batch ${i / BATCH + 1}: no translation (${response.stop_reason})`);
      continue;
    }

    const byId = new Map(batch.map((e) => [e.id, e]));
    const updates = response.parsed_output.items.filter((x) => byId.has(x.id));
    await Promise.all(
      updates.map((x) => {
        const src = byId.get(x.id)!;
        return db
          .from('events')
          .update({
            title_ar: x.title_ar,
            description_ar: src.description ? x.description_ar : null,
            tagline_ar: src.tagline ? x.tagline_ar : null,
            translation_source: translationSource(src.title, src.description),
          })
          .eq('id', x.id);
      }),
    );
    done += updates.length;
    console.log(`  batch ${i / BATCH + 1}: ${updates.length} translated`);
  }
  console.log(`Done: ${done} events translated.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
