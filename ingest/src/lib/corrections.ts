import type { SupabaseClient } from '@supabase/supabase-js';

export type Field = 'location' | 'url' | 'image' | 'time' | 'text' | 'override' | 'status';

/** JSON with sorted keys: the database stores jsonb keys in its own order, so compare this way. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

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
    const same = existing.some((x) => canonical(x.proposed_value) === canonical(p.proposed_value));
    if (same) continue;
    const { error: insErr } = await db.from('event_corrections').insert(p);
    if (insErr) throw insErr;
    queued++;
  }
  return queued;
}

/**
 * Writes every approved correction (and every admin-portal edit) onto its event, via the shared SQL
 * function apply_event_corrections(). Runs after each import, since the feed puts its own values back.
 */
export async function applyCorrections(db: SupabaseClient): Promise<number> {
  const { data, error } = await db.rpc('apply_event_corrections');
  if (error) throw error;
  return data as number;
}
