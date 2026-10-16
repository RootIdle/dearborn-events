/**
 * Walk through Instagram drafts and approve or reject each one.
 * Approving publishes it to the app (via the on_candidate_approved trigger).
 *
 *   npm run review
 */
import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline/promises';

import type { ExtractedEvent } from './lib/extract-event.js';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/Detroit', dateStyle: 'medium', timeStyle: 'short' }) : '?';

async function main() {
  const { data, error } = await db
    .from('event_candidates')
    .select('id, permalink, extracted, account:instagram_accounts(username)')
    .eq('status', 'pending')
    .order('created_at');
  if (error) throw error;
  if (!data.length) return console.log('No drafts waiting for review.');

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let approved = 0;
  for (const [i, c] of data.entries()) {
    const x = c.extracted as ExtractedEvent;
    const account = (c.account as unknown as { username: string } | null)?.username;
    console.log(`\n(${i + 1}/${data.length}) @${account} — ${x.confidence} confidence`);
    console.log(`  ${x.title}`);
    console.log(`  ${when(x.starts_at)}${x.ends_at ? ` – ${when(x.ends_at)}` : ''}${x.all_day ? ' (all day)' : ''}`);
    console.log(`  ${x.location ?? 'no location'} · ${x.price_text ?? 'price n/a'} · ${x.category}`);
    if (x.description) console.log(`  ${x.description}`);
    console.log(`  ${c.permalink}`);

    const answer = (await rl.question('  [a]pprove  [r]eject  [s]kip  [q]uit > ')).trim().toLowerCase();
    if (answer === 'q') break;
    if (answer === 'a' || answer === 'r') {
      const { error: upErr } = await db
        .from('event_candidates')
        .update({ status: answer === 'a' ? 'approved' : 'rejected', reviewed_at: new Date().toISOString() })
        .eq('id', c.id);
      if (upErr) console.log(`  ! ${upErr.message}`);
      else if (answer === 'a') approved++;
    }
  }
  rl.close();
  console.log(`\nPublished ${approved} event(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
