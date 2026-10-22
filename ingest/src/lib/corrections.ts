import type { SupabaseClient } from '@supabase/supabase-js';

import { normalizeText } from './normalize.js';

export type Field = 'location' | 'url' | 'image' | 'time' | 'text';

export type Proposal = {
  source_id: number;
  external_uid: string;
  event_id: string;
  field: Field;
  current_value: string | null;
  proposed_value: Record<string, unknown>;
  evidence_url: string | null;
  note: string | null;
};

/** Queues proposals for review, skipping any already queued, approved or rejected with the same value. */
export async function propose(db: SupabaseClient, proposals: Proposal[]): Promise<number> {
  let queued = 0;
  for (const p of proposals) {
    const { data: existing, error } = await db
      .from('event_corrections')
      .select('proposed_value')
      .eq('source_id', p.source_id)
      .eq('external_uid', p.external_uid)
      .eq('field', p.field);
    if (error) throw error;
    const same = existing.some((x) => JSON.stringify(x.proposed_value) === JSON.stringify(p.proposed_value));
    if (same) continue;
    const { error: insErr } = await db.from('event_corrections').insert(p);
    if (insErr) throw insErr;
    queued++;
  }
  return queued;
}

/**
 * Writes every approved correction onto its event. Runs after each import (the feed would otherwise
 * put its own values back) and right after approving in the review tool.
 */
export async function applyCorrections(db: SupabaseClient): Promise<number> {
  const { data, error } = await db
    .from('event_corrections')
    .select('id, source_id, external_uid, field, proposed_value')
    .eq('status', 'approved')
    .order('reviewed_at');
  if (error) throw error;

  let applied = 0;
  for (const c of data) {
    const { data: ev } = await db.from('events').select('id').eq('source_id', c.source_id).eq('external_uid', c.external_uid).maybeSingle();
    if (!ev) continue; // the event is gone (past or removed upstream)
    const v = c.proposed_value as Record<string, string | boolean | null>;
    let patch: Record<string, unknown> = {};

    if (c.field === 'location') {
      const location = `${v.name}, ${v.address}`;
      const { data: venue, error: vErr } = await db
        .from('venues')
        .upsert({ name: v.name, address: v.address, match_key: normalizeText(location) }, { onConflict: 'match_key' })
        .select('id')
        .single();
      if (vErr) throw vErr;
      patch = { location_text: location, venue_id: venue.id };
    } else if (c.field === 'url') {
      patch = { url: v.url };
    } else if (c.field === 'image') {
      patch = { image_url: v.image_url, image_source: 'city', image_origin_url: v.origin ?? null };
    } else if (c.field === 'time') {
      patch = { starts_at: v.starts_at, ends_at: v.ends_at ?? null, all_day: !!v.all_day };
    } else {
      continue; // 'text': approval OKs the flagged words; enrich.ts releases the description
    }

    const { error: upErr } = await db.from('events').update(patch).eq('id', ev.id);
    if (upErr) throw upErr;
    await db.from('event_corrections').update({ event_id: ev.id }).eq('id', c.id);
    applied++;
  }
  return applied;
}
