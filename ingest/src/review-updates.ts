/**
 * Review what the page-check bot found before it goes live.
 *
 *   npm run review:updates                      # walk through each proposal: approve / reject / skip
 *   npm run review:updates -- --list            # print everything waiting, with ids
 *   npm run review:updates -- --approve 3,4,9   # approve by id (also --reject 5,6)
 *   npm run review:updates -- --approve-all location   # approve every pending proposal of one kind
 *
 * Approved changes are applied right away and re-applied after every import.
 */
import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline/promises';

import { applyCorrections, type Field } from './lib/corrections.js';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

type Pending = {
  id: number;
  field: Field;
  current_value: string | null;
  proposed_value: Record<string, unknown>;
  evidence_url: string | null;
  note: string | null;
  event: { title: string; starts_at: string } | null;
};

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Detroit', dateStyle: 'medium', timeStyle: 'short' });

function describe(p: Pending): string {
  const v = p.proposed_value;
  const proposed =
    p.field === 'location' ? `${v.name}, ${v.address}`
    : p.field === 'url' ? String(v.url)
    : p.field === 'image' ? String(v.image_url)
    : p.field === 'text' ? `these words are correct as written: ${(v.words as string[]).join(', ')}`
    : `${when(String(v.starts_at))}${v.ends_at ? ` – ${when(String(v.ends_at))}` : ''}${v.all_day ? ' (all day)' : ''}`;
  return [
    `#${p.id}  ${p.field.toUpperCase()}  ·  ${p.event?.title ?? '(event no longer listed)'}${p.event ? `  ·  ${when(p.event.starts_at)}` : ''}`,
    `   now:      ${p.current_value ?? '(nothing)'}`,
    `   proposed: ${proposed}`,
    p.note ? `   why:      ${p.note}` : null,
    p.evidence_url ? `   check:    ${p.evidence_url}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

async function setStatus(ids: number[], status: 'approved' | 'rejected') {
  if (!ids.length) return;
  const { error } = await db.from('event_corrections').update({ status, reviewed_at: new Date().toISOString() }).in('id', ids).eq('status', 'pending');
  if (error) throw error;
}

const idsArg = (flag: string) =>
  (process.argv[process.argv.indexOf(flag) + 1] ?? '')
    .split(',')
    .map(Number)
    .filter(Boolean);

async function main() {
  const { data, error } = await db
    .from('event_corrections')
    .select('id, field, current_value, proposed_value, evidence_url, note, event:events(title, starts_at)')
    .eq('status', 'pending')
    .order('field')
    .order('id')
    .returns<Pending[]>();
  if (error) throw error;

  const args = process.argv;
  if (args.includes('--list')) {
    if (!data.length) return console.log('Nothing waiting for review.');
    for (const p of data) console.log(`${describe(p)}\n`);
    return console.log(`${data.length} waiting. Approve with --approve <ids> or run without flags to go one by one.`);
  }

  let approved: number[] = [];
  let rejected: number[] = [];
  if (args.includes('--approve') || args.includes('--reject') || args.includes('--approve-all')) {
    approved = args.includes('--approve-all') ? data.filter((p) => p.field === args[args.indexOf('--approve-all') + 1]).map((p) => p.id) : idsArg('--approve');
    rejected = idsArg('--reject');
  } else {
    if (!data.length) return console.log('Nothing waiting for review.');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    for (const [i, p] of data.entries()) {
      console.log(`\n(${i + 1}/${data.length}) ${describe(p)}`);
      const a = (await rl.question('   [a]pprove  [r]eject  [s]kip  [A] approve all remaining of this kind  [q]uit > ')).trim();
      if (a === 'q') break;
      if (a === 'A') {
        approved.push(...data.slice(i).filter((x) => x.field === p.field).map((x) => x.id));
        continue;
      }
      if (a.toLowerCase() === 'a' && !approved.includes(p.id)) approved.push(p.id);
      if (a.toLowerCase() === 'r') rejected.push(p.id);
    }
    rl.close();
  }

  approved = [...new Set(approved)].filter((id) => !rejected.includes(id));
  await setStatus(approved, 'approved');
  await setStatus(rejected, 'rejected');
  const applied = approved.length ? await applyCorrections(db) : 0;
  if (data.some((p) => p.field === 'text' && approved.includes(p.id))) console.log('Approved text is released on the next import (npm run ingest or npm run enrich).');
  console.log(`\nApproved ${approved.length}, rejected ${rejected.length}. ${applied} correction(s) now live in the app.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
