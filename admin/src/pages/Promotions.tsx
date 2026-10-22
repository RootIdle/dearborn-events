import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase, uploadImage } from '../supabase';

type Business = {
  id: string;
  name: string;
  tagline: string | null;
  tagline_ar: string | null;
  description: string | null;
  logo_url: string | null;
  image_url: string | null;
  website: string | null;
  phone: string | null;
  address: string | null;
  category: string | null;
  contact_email: string | null;
};

type Placement = {
  id: string;
  business_id: string;
  slot: 'day' | 'week';
  starts_on: string;
  ends_on: string;
  status: 'pending' | 'active' | 'cancelled';
  headline: string | null;
  headline_ar: string | null;
  cta_label: string | null;
  cta_url: string | null;
  price_cents: number | null;
  business: { name: string } | null;
};

type Stat = { placement_id: string; impressions: number; unique_viewers: number; taps: number };

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function PromotionsPage() {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [stats, setStats] = useState<Map<string, Stat>>(new Map());
  const [editBiz, setEditBiz] = useState<Business | 'new' | null>(null);
  const [editPl, setEditPl] = useState<Placement | 'new' | null>(null);

  const load = useCallback(async () => {
    const [b, p, s] = await Promise.all([
      supabase.from('businesses').select('*').order('name').returns<Business[]>(),
      supabase.from('featured_placements').select('*, business:businesses(name)').order('starts_on', { ascending: false }).returns<Placement[]>(),
      supabase.rpc('admin_placement_stats'),
    ]);
    setBusinesses(b.data ?? []);
    setPlacements(p.data ?? []);
    setStats(new Map(((s.data ?? []) as Stat[]).map((x) => [x.placement_id, x])));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const t = today();
  return (
    <>
      <div className="head">
        <div>
          <h1>Promotions</h1>
          <p className="muted">Featured businesses at the top of Discover. One Day and one Week spot at a time, always labeled Sponsored.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEditBiz('new')}>+ Business</button>
          <button className="btn primary" disabled={!businesses.length} onClick={() => setEditPl('new')}>+ Placement</button>
        </div>
      </div>

      <h2>Placements</h2>
      {placements.length ? (
        <table style={{ marginBottom: 28 }}>
          <thead>
            <tr>
              <th>Business</th>
              <th>Spot</th>
              <th>Dates</th>
              <th>Status</th>
              <th>Views</th>
              <th>Unique</th>
              <th>Taps</th>
            </tr>
          </thead>
          <tbody>
            {placements.map((p) => {
              const s = stats.get(p.id);
              const live = p.status === 'active' && p.starts_on <= t && p.ends_on >= t;
              return (
                <tr key={p.id} className="click" onClick={() => setEditPl(p)}>
                  <td>
                    <b>{p.business?.name}</b>
                    <div className="faint">{p.headline}</div>
                  </td>
                  <td>Business of the {p.slot}</td>
                  <td>
                    {fmtDate(p.starts_on, false)}
                    {p.ends_on !== p.starts_on ? ` – ${fmtDate(p.ends_on, false)}` : ''}
                  </td>
                  <td>
                    {live ? <span className="tag green">Live now</span> : <span className={`tag ${p.status === 'cancelled' ? 'red' : p.status === 'pending' ? 'amber' : ''}`}>{p.status}</span>}
                  </td>
                  <td>{s?.impressions ?? 0}</td>
                  <td>{s?.unique_viewers ?? 0}</td>
                  <td>{s?.taps ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="card empty" style={{ marginBottom: 28 }}>No placements yet. Add a business, then book its first spot.</div>
      )}

      <h2>Businesses</h2>
      {businesses.length ? (
        <table>
          <thead>
            <tr>
              <th style={{ width: 64 }}></th>
              <th>Name</th>
              <th>Category</th>
              <th>Contact</th>
            </tr>
          </thead>
          <tbody>
            {businesses.map((b) => (
              <tr key={b.id} className="click" onClick={() => setEditBiz(b)}>
                <td>{b.logo_url || b.image_url ? <img className="thumb" src={(b.logo_url ?? b.image_url)!} alt="" /> : <div className="thumb" />}</td>
                <td>
                  <b>{b.name}</b>
                  <div className="faint">{b.tagline}</div>
                </td>
                <td>{b.category}</td>
                <td className="faint">{[b.contact_email, b.phone].filter(Boolean).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="card empty">No businesses yet.</div>
      )}

      {editBiz ? <BusinessEditor biz={editBiz === 'new' ? null : editBiz} onClose={() => setEditBiz(null)} onSaved={() => { setEditBiz(null); load(); }} /> : null}
      {editPl ? (
        <PlacementEditor placement={editPl === 'new' ? null : editPl} businesses={businesses} onClose={() => setEditPl(null)} onSaved={() => { setEditPl(null); load(); }} />
      ) : null}
    </>
  );
}

function useForm<T extends object>(initial: T) {
  const [f, setF] = useState<T>(initial);
  const set = (k: keyof T, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  return [f, set] as const;
}

const blankToNull = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' && !v.trim() ? null : typeof v === 'string' ? v.trim() : v])) as T;

function BusinessEditor({ biz, onClose, onSaved }: { biz: Business | null; onClose: () => void; onSaved: () => void }) {
  const [f, set] = useForm<Omit<Business, 'id'>>({
    name: biz?.name ?? '', tagline: biz?.tagline ?? '', tagline_ar: biz?.tagline_ar ?? '', description: biz?.description ?? '', logo_url: biz?.logo_url ?? '',
    image_url: biz?.image_url ?? '', website: biz?.website ?? '', phone: biz?.phone ?? '', address: biz?.address ?? '', category: biz?.category ?? '', contact_email: biz?.contact_email ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const row = blankToNull(f);
    const { error } = biz ? await supabase.from('businesses').update(row).eq('id', biz.id) : await supabase.from('businesses').insert(row);
    setBusy(false);
    if (error) setError(errorText(error));
    else onSaved();
  };

  const input = (k: keyof typeof f, label: string, full = false, dir?: 'rtl') => (
    <div className={`field${full ? ' full' : ''}`}>
      <label>{label}</label>
      <input dir={dir} value={String(f[k] ?? '')} onChange={(e) => set(k, e.target.value)} />
    </div>
  );
  const upload = (k: 'logo_url' | 'image_url', label: string) => (
    <div className="field">
      <label>{label}</label>
      {f[k] ? <img className="preview" style={{ maxHeight: 120 }} src={String(f[k])} alt="" /> : null}
      <input
        type="file"
        accept="image/*"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          try {
            set(k, await uploadImage(file, 'businesses'));
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );

  return (
    <Drawer title={biz ? 'Edit business' : 'Add business'} busy={busy} onClose={onClose} onSave={save} error={error}>
      <div className="form">
        {input('name', 'Name', true)}
        {input('tagline', 'Tagline (shown on the card)', true)}
        {input('tagline_ar', 'Tagline (Arabic)', true, 'rtl')}
        <div className="field full">
          <label>Description</label>
          <textarea value={String(f.description ?? '')} onChange={(e) => set('description', e.target.value)} />
        </div>
        {upload('logo_url', 'Logo')}
        {upload('image_url', 'Photo')}
        {input('website', 'Website')}
        {input('phone', 'Phone')}
        {input('address', 'Address', true)}
        {input('category', 'Category (e.g. restaurant, salon)')}
        {input('contact_email', 'Contact email (private)')}
      </div>
    </Drawer>
  );
}

function PlacementEditor({ placement, businesses, onClose, onSaved }: { placement: Placement | null; businesses: Business[]; onClose: () => void; onSaved: () => void }) {
  const [f, set] = useForm({
    business_id: placement?.business_id ?? businesses[0]?.id ?? '',
    slot: placement?.slot ?? 'day',
    starts_on: placement?.starts_on ?? today(),
    ends_on: placement?.ends_on ?? today(),
    status: placement?.status ?? 'active',
    headline: placement?.headline ?? '',
    headline_ar: placement?.headline_ar ?? '',
    cta_label: placement?.cta_label ?? '',
    cta_url: placement?.cta_url ?? '',
    price: placement?.price_cents != null ? String(placement.price_cents / 100) : '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const { price, ...rest } = blankToNull(f);
    const row = { ...rest, price_cents: price ? Math.round(Number(price) * 100) : null };
    const { error } = placement ? await supabase.from('featured_placements').update(row).eq('id', placement.id) : await supabase.from('featured_placements').insert(row);
    setBusy(false);
    if (error) setError(errorText(error));
    else onSaved();
  };

  return (
    <Drawer title={placement ? 'Edit placement' : 'Book a placement'} busy={busy} onClose={onClose} onSave={save} error={error}>
      <div className="form">
        <div className="field full">
          <label>Business</label>
          <select value={f.business_id} onChange={(e) => set('business_id', e.target.value)}>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Spot</label>
          <select
            value={f.slot}
            onChange={(e) => {
              set('slot', e.target.value);
              set('ends_on', e.target.value === 'week' ? addDays(f.starts_on, 6) : f.starts_on);
            }}>
            <option value="day">Business of the Day</option>
            <option value="week">Business of the Week</option>
          </select>
        </div>
        <div className="field">
          <label>Status</label>
          <select value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="active">Active (shows in the app on its dates)</option>
            <option value="pending">Pending (booked, not shown)</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="field">
          <label>Starts</label>
          <input
            type="date"
            value={f.starts_on}
            onChange={(e) => {
              set('starts_on', e.target.value);
              set('ends_on', f.slot === 'week' ? addDays(e.target.value, 6) : e.target.value);
            }}
          />
        </div>
        <div className="field">
          <label>Ends</label>
          <input type="date" value={f.ends_on} onChange={(e) => set('ends_on', e.target.value)} />
        </div>
        <div className="field full">
          <label>Headline (optional; defaults to the tagline)</label>
          <input value={f.headline} onChange={(e) => set('headline', e.target.value)} />
        </div>
        <div className="field full">
          <label>Headline (Arabic)</label>
          <input dir="rtl" value={f.headline_ar} onChange={(e) => set('headline_ar', e.target.value)} />
        </div>
        <div className="field">
          <label>Button label</label>
          <input value={f.cta_label} placeholder="Order now" onChange={(e) => set('cta_label', e.target.value)} />
        </div>
        <div className="field">
          <label>Button link</label>
          <input value={f.cta_url} placeholder="https://" onChange={(e) => set('cta_url', e.target.value)} />
        </div>
        <div className="field">
          <label>Price paid ($, private)</label>
          <input inputMode="decimal" value={f.price} onChange={(e) => set('price', e.target.value)} />
        </div>
      </div>
    </Drawer>
  );
}

export function Drawer({ title, busy, error, onClose, onSave, children }: { title: string; busy: boolean; error: string | null; onClose: () => void; onSave: () => void; children: React.ReactNode }) {
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar">
          <h1 style={{ fontSize: 22 }}>{title}</h1>
          <div className="row">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
        {error ? <div className="notice err">{error}</div> : null}
        {children}
      </div>
    </div>
  );
}
