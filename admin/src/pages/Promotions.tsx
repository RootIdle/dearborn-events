import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';
import { RateCard } from './RateCard';

/**
 * Paid event promotions (organizers request them at exploredearborn.com/promote or on the submit form).
 * Payment is by invoice from Zoho Books, outside the app: Approve books the dates and marks it invoiced,
 * Mark paid puts it live. Nothing runs before it is paid (or comped).
 */
type Promotion = {
  id: string;
  created_at: string;
  kind: 'featured' | 'boost' | 'spot';
  /** Spotlight card 1 to 5 (null for the older Featured and Boost). */
  position: number | null;
  package: string | null;
  price_cents: number;
  status: 'awaiting_payment' | 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
  payment_status: 'unpaid' | 'invoiced' | 'paid' | 'authorized' | 'captured' | 'released' | 'refunded' | 'failed' | 'comped';
  invoice_number: string | null;
  invoiced_at: string | null;
  paid_at: string | null;
  event_id: string | null;
  submission_id: string | null;
  starts_on: string | null;
  ends_on: string | null;
  contact_name: string;
  contact_email: string;
  organization: string | null;
  report_token: string;
  review_note: string | null;
  event: { title: string; starts_at: string; status: string; sold_out: boolean } | null;
  submission: { title: string; status: string } | null;
};

type Package = { code: string; kind: string; position: number | null; label: string; days: number; price_cents: number; active: boolean };
type Report = {
  kind: string; starts_on: string; ends_on: string;
  event: { title: string } | null;
  totals: { views: number; people: number; taps: number; tickets: number; saves: number; likes: number; going: number };
  daily: { day: string; views: number; taps: number; tickets: number }[];
};
type Summary = { from: string; to: string; revenue_cents: number; promotions: (Report & { id: string; price_cents: number; contact_email: string; organization: string | null; payment_status: string })[] };

const VIEWS = { review: 'Review', invoiced: 'Awaiting payment', live: 'Live & scheduled', past: 'Past', summary: 'Monthly summary', rates: 'Rate card' } as const;
type View = keyof typeof VIEWS;

const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const reportUrl = (p: Promotion) => `https://exploredearborn.com/report/?t=${p.report_token}`;

const PAYMENT_TAG: Record<Promotion['payment_status'], string> = {
  unpaid: 'tag', invoiced: 'tag amber', paid: 'tag green', authorized: 'tag amber', captured: 'tag green', released: 'tag', refunded: 'tag red', failed: 'tag red', comped: 'tag green',
};
const PAYMENT_TEXT: Record<Promotion['payment_status'], string> = {
  unpaid: 'not invoiced', invoiced: 'invoice sent', paid: 'paid', authorized: 'card on hold', captured: 'charged (card)', released: 'hold released', refunded: 'refunded', failed: 'failed', comped: 'free',
};
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th'];
/** "Spotlight 2nd", or Featured / Boost for promotions booked before Spotlight. */
const kindLabel = (p: { kind: string; position?: number | null }) =>
  p.kind === 'spot' ? `Spotlight ${ORDINAL[(p.position ?? 1) - 1] ?? ''}`.trim() : p.kind === 'featured' ? 'Featured' : 'Boost';

/** Paid or free: the only promotions that actually show in the app. */
const isPaid = (p: Promotion) => ['paid', 'captured', 'comped'].includes(p.payment_status);

export function PromotionsPage() {
  const [view, setView] = useState<View>('review');
  const [rows, setRows] = useState<Promotion[] | null>(null);
  const [packages, setPackages] = useState<Package[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [report, setReport] = useState<Promotion | null>(null);
  const [adding, setAdding] = useState(false);
  const [pricing, setPricing] = useState(false);

  const load = useCallback(async () => {
    const [p, k] = await Promise.all([
      supabase
        .from('promotions')
        .select('*, event:events(title, starts_at, status, sold_out), submission:event_submissions(title, status)')
        .neq('status', 'awaiting_payment')
        .order('created_at', { ascending: false })
        .limit(300)
        .returns<Promotion[]>(),
      supabase.from('promotion_packages').select('*').order('sort_order').returns<Package[]>(),
    ]);
    setRows(p.data ?? []);
    setPackages(k.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const t = today();
  const open = (p: Promotion) => p.status === 'pending' || (p.status === 'approved' && (!isPaid(p) || (p.ends_on ?? '') >= t));
  const shown = (rows ?? []).filter((p) =>
    view === 'review' ? p.status === 'pending'
      : view === 'invoiced' ? p.status === 'approved' && !isPaid(p)
        : view === 'live' ? p.status === 'approved' && isPaid(p) && (p.ends_on ?? '') >= t
          : view === 'past' ? !open(p)
            : false,
  );
  const waiting = (rows ?? []).filter((p) => p.status === 'pending').length;
  const unpaid = (rows ?? []).filter((p) => p.status === 'approved' && !isPaid(p)).length;

  const act = async (p: Promotion, action: 'approve' | 'paid' | 'comp' | 'reject' | 'cancel') => {
    const label = {
      approve: `Approve it and book its dates? Then send ${p.contact_email} a ${money(p.price_cents)} invoice from Zoho Books. It goes live once you mark it paid.`,
      paid: `Mark the ${money(p.price_cents)} invoice paid? It goes live right away${p.kind === 'boost' ? ' and runs its full term from today' : ''}.`,
      comp: 'Run it for free? It goes live right away and won’t be billed.',
      reject: 'Reject this request? Nothing is owed.',
      cancel: 'Take it down? Any refund happens in Zoho Books.',
    }[action];
    if (!confirm(label)) return;
    // The Zoho invoice number, for the record (asked when invoicing, or when marking paid if it wasn't given).
    const invoice = action === 'approve' || (action === 'paid' && !p.invoice_number) ? prompt('Zoho invoice number (optional):') ?? '' : '';
    const note = action === 'reject' || action === 'cancel' ? prompt('Note for the record (optional, private):') ?? '' : '';
    setMsg(null);
    const { data, error } = await supabase.functions.invoke('promotion-review', { body: { promotion_id: p.id, action, note, invoice_number: invoice } });
    if (error || data?.error) {
      let text = data?.error ?? errorText(error);
      try {
        text = (await (error as { context?: Response }).context?.json())?.error ?? text;
      } catch {
        // keep the generic message
      }
      setMsg({ ok: false, text });
    } else {
      setMsg({
        ok: true,
        text: {
          approve: `Approved and marked invoiced. Send the ${money(p.price_cents)} invoice from Zoho Books; it waits under Awaiting payment until you mark it paid.`,
          paid: `Paid. Live ${fmtDate(data?.starts_on, false)} – ${fmtDate(data?.ends_on, false)}. Send them the results link from the row.`,
          comp: `Comped. Live ${fmtDate(data?.starts_on, false)} – ${fmtDate(data?.ends_on, false)}.`,
          reject: 'Rejected.',
          cancel: 'Taken down. Refund it in Zoho Books if needed.',
        }[action],
      });
    }
    load();
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Promotions</h1>
          <p className="muted">Spotlight: the 5 swipeable cards at the top of Trending on Discover, one event per position at a time. Events only. Approve, send the invoice from Zoho Books, then mark it paid: it goes live only once paid.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setPricing(true)}>Prices</button>
          <button className="btn primary" onClick={() => setAdding(true)}>Add a free promotion</button>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 16 }}>
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button key={v} className={`btn${view === v ? ' primary' : ''}`} onClick={() => setView(v)}>
            {VIEWS[v]}{v === 'review' && waiting ? ` (${waiting})` : v === 'invoiced' && unpaid ? ` (${unpaid})` : ''}
          </button>
        ))}
      </div>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}

      {view === 'rates' ? (
        <RateCard packages={packages} onPricesChanged={load} />
      ) : view === 'summary' ? (
        <MonthlySummary />
      ) : !rows ? (
        <p className="muted">Loading…</p>
      ) : !shown.length ? (
        <div className="card empty">{view === 'review' ? 'Nothing waiting for review.' : view === 'invoiced' ? 'No invoices waiting on payment.' : view === 'live' ? 'No promotions running or scheduled.' : 'Nothing here yet.'}</div>
      ) : (
        <table>
          <thead>
            <tr><th>Event</th><th>Promotion</th><th>Dates</th><th>Organizer</th><th>Payment</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const title = p.event?.title ?? p.submission?.title ?? '(event removed)';
              const needsEvent = !p.event_id && p.submission?.status === 'pending';
              return (
                <tr key={p.id}>
                  <td>
                    <b>{title}</b>
                    <div className="faint">
                      {p.event ? fmtDate(p.event.starts_at) : needsEvent ? 'New submission: approve it in Submissions first' : ''}
                      {p.event?.sold_out ? ' · sold out' : ''}
                      {p.event && p.event.status !== 'scheduled' ? ` · ${p.event.status}` : ''}
                    </div>
                  </td>
                  <td>
                    <span className={`tag${p.kind !== 'boost' ? ' amber' : ''}`}>{kindLabel(p)}</span>
                    <div className="faint">{packages.find((k) => k.code === p.package)?.label ?? 'Free'} · {money(p.price_cents)}</div>
                  </td>
                  <td className="faint" style={{ whiteSpace: 'nowrap' }}>
                    {p.kind === 'boost' && !isPaid(p) ? 'Starts when paid' : `${fmtDate(p.starts_on, false)} –`}
                    <br />
                    {p.kind === 'boost' && !isPaid(p) ? `up to ${fmtDate(p.ends_on, false)}` : fmtDate(p.ends_on, false)}
                  </td>
                  <td>
                    {p.contact_name}
                    <div className="faint">{p.organization ? `${p.organization} · ` : ''}<a href={`mailto:${p.contact_email}`}>{p.contact_email}</a></div>
                  </td>
                  <td>
                    <span className={PAYMENT_TAG[p.payment_status]}>{PAYMENT_TEXT[p.payment_status]}</span>
                    {p.invoice_number ? <div className="faint">Invoice {p.invoice_number}</div> : null}
                    {p.status !== 'approved' && p.status !== 'pending' ? <div className="faint">{p.status}</div> : null}
                    {p.review_note ? <div className="faint">{p.review_note}</div> : null}
                  </td>
                  <td>
                    <div className="row">
                      {p.status === 'pending' ? (
                        <>
                          <button className="btn ok small" disabled={!p.event_id} title={needsEvent ? 'Approve the event in Submissions first' : ''} onClick={() => act(p, 'approve')}>Approve & invoice</button>
                          <button className="btn danger small" onClick={() => act(p, 'reject')}>Reject</button>
                        </>
                      ) : null}
                      {p.status === 'approved' && !isPaid(p) ? (
                        <>
                          <button className="btn ok small" onClick={() => act(p, 'paid')}>Mark paid</button>
                          <button className="btn small" onClick={() => act(p, 'comp')}>Comp</button>
                        </>
                      ) : null}
                      {p.status === 'approved' && isPaid(p) ? <button className="btn small" onClick={() => setReport(p)}>Results</button> : null}
                      {p.status === 'approved' ? <button className="btn danger small" onClick={() => act(p, 'cancel')}>Take down</button> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {report ? <ReportDrawer p={report} onClose={() => setReport(null)} /> : null}
      {adding ? <AddFree packages={packages} onClose={(text) => { setAdding(false); if (text) { setMsg({ ok: true, text }); load(); } }} /> : null}
      {pricing ? <PriceDrawer packages={packages} onClose={() => { setPricing(false); load(); }} /> : null}
    </>
  );
}

function Stats({ r }: { r: Report }) {
  const t = r.totals;
  const max = Math.max(1, ...r.daily.map((d) => d.views));
  return (
    <>
      <div className="grid stats" style={{ margin: '14px 0' }}>
        <div className="card stat"><b>{t.views}</b>views</div>
        <div className="card stat"><b>{t.people}</b>people reached</div>
        <div className="card stat"><b>{t.taps}</b>taps</div>
        <div className="card stat"><b>{t.tickets}</b>ticket taps</div>
        <div className="card stat"><b>{t.saves}</b>saves</div>
        <div className="card stat"><b>{t.likes}</b>likes</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 140 }}>
        {r.daily.map((d) => (
          <div key={d.day} title={`${d.day}: ${d.views} views, ${d.taps} taps`} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 3, fontSize: 11 }}>
            <div style={{ width: '100%', minHeight: 2, height: `${(d.views / max) * 100}%`, background: 'var(--teal, #0e4a5c)', borderRadius: '4px 4px 0 0' }} />
            <span className="faint">{d.day.slice(5)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

type SentEmail = { id: string; to_email: string; status: string; error: string | null; created_at: string; sent_by: string | null };

const EMAIL_TAG: Record<string, [string, string]> = {
  sending: ['tag', 'Sending…'],
  sent: ['tag amber', 'Sent, waiting for delivery'],
  delivered: ['tag green', 'Delivered'],
  delivery_delayed: ['tag amber', 'Delayed, still trying'],
  bounced: ['tag red', 'Bounced: address didn’t accept it'],
  complained: ['tag red', 'Marked as spam'],
  failed: ['tag red', 'Not sent'],
};

function ReportDrawer({ p, onClose }: { p: Promotion; onClose: () => void }) {
  const [r, setR] = useState<Report | null>(null);
  const [copied, setCopied] = useState(false);
  const [to, setTo] = useState(p.contact_email);
  const [emails, setEmails] = useState<SentEmail[]>([]);
  const [sending, setSending] = useState(false);
  const [mailMsg, setMailMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadEmails = useCallback(async (check: boolean) => {
    // Ask Resend for the latest delivery status first, then show what we have.
    if (check) await supabase.functions.invoke('promotion-email', { body: { promotion_id: p.id, action: 'status' } });
    const { data } = await supabase.from('promotion_emails').select('id, to_email, status, error, created_at, sent_by').eq('promotion_id', p.id).order('created_at', { ascending: false }).returns<SentEmail[]>();
    setEmails(data ?? []);
  }, [p.id]);

  useEffect(() => {
    supabase.rpc('admin_promotion_report', { p_id: p.id }).then(({ data }) => setR(data as Report));
    loadEmails(true);
  }, [p.id, loadEmails]);

  // While an email is on its way, check again every few seconds.
  useEffect(() => {
    if (!emails.some((e) => ['sending', 'sent', 'delivery_delayed'].includes(e.status))) return;
    const t = setTimeout(() => loadEmails(true), 5000);
    return () => clearTimeout(t);
  }, [emails, loadEmails]);

  const send = async () => {
    if (!confirm(`Email the results link to ${to}?`)) return;
    setSending(true);
    setMailMsg(null);
    const { data, error } = await supabase.functions.invoke('promotion-email', { body: { promotion_id: p.id, action: 'send', to } });
    let text = data?.error ?? (error ? errorText(error) : '');
    if (error) {
      try {
        text = (await (error as { context?: Response }).context?.json())?.error ?? text;
      } catch {
        // keep the generic message
      }
    }
    setSending(false);
    setMailMsg(text ? { ok: false, text } : { ok: true, text: `Sent to ${data.to}. Delivery status appears below.` });
    loadEmails(false);
  };
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar">
          <h2 style={{ margin: 0 }}>{p.event?.title ?? 'Results'}</h2>
          <button className="btn small" onClick={onClose}>Close</button>
        </div>
        <p className="muted">{kindLabel(p)} · {fmtDate(p.starts_on, false)} – {fmtDate(p.ends_on, false)} · {p.contact_name} ({p.contact_email})</p>
        <div className="card" style={{ marginBottom: 14 }}>
          <b>Their results link</b>
          <p className="faint" style={{ wordBreak: 'break-all' }}>{reportUrl(p)}</p>
          <div className="row">
            <button className="btn small primary" onClick={() => navigator.clipboard.writeText(reportUrl(p)).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy link'}</button>
            <a className="btn small" href={reportUrl(p)} target="_blank" rel="noreferrer noopener">Open</a>
          </div>
        </div>
        <div className="card" style={{ marginBottom: 14 }}>
          <b>Email the results link</b>
          {mailMsg ? <div className={`notice ${mailMsg.ok ? 'ok' : 'err'}`} style={{ marginTop: 8 }}>{mailMsg.text}</div> : null}
          <div className="row" style={{ marginTop: 8 }}>
            <input type="email" value={to} onChange={(e) => setTo(e.target.value)} style={{ flex: 1, minWidth: 220, border: '1px solid var(--line)', borderRadius: 999, padding: '8px 14px' }} />
            <button className="btn small primary" disabled={sending || !to.includes('@')} onClick={send}>{sending ? 'Sending…' : 'Send results email'}</button>
          </div>
          <p className="faint" style={{ margin: '6px 0 0' }}>From hello@exploredearborn.com, with a button to their results page. Replies come to you.</p>
          {emails.length ? (
            <table style={{ marginTop: 10 }}>
              <tbody>
                {emails.map((e) => (
                  <tr key={e.id}>
                    <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(e.created_at)}</td>
                    <td>{e.to_email}</td>
                    <td><span className={(EMAIL_TAG[e.status] ?? EMAIL_TAG.sent)[0]}>{(EMAIL_TAG[e.status] ?? EMAIL_TAG.sent)[1]}</span>{e.error ? <div className="faint">{e.error}</div> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="faint" style={{ margin: '8px 0 0' }}>No emails sent yet.</p>}
        </div>
        {r ? <Stats r={r} /> : <p className="muted">Loading…</p>}
        <p className="faint">Views count each person once a day. Taps are opens of the event; ticket taps are taps on Get tickets.</p>
      </div>
    </div>
  );
}

function MonthlySummary() {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [s, setS] = useState<Summary | null>(null);
  useEffect(() => {
    setS(null);
    supabase.rpc('admin_promotion_summary', { p_month: `${month}-01` }).then(({ data }) => setS(data as Summary));
  }, [month]);
  const sum = (k: keyof Report['totals']) => (s?.promotions ?? []).reduce((a, p) => a + (p.totals?.[k] ?? 0), 0);
  return (
    <div className="summary">
      <div className="toolbar no-print">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ minWidth: 0 }} />
        <button className="btn" onClick={() => print()}>Print or save as PDF</button>
      </div>
      {!s ? <p className="muted">Loading…</p> : (
        <>
          <h2>Explore Dearborn promotions · {new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
          <div className="grid stats" style={{ margin: '14px 0' }}>
            <div className="card stat"><b>{s.promotions.length}</b>promotions</div>
            <div className="card stat"><b>{sum('views')}</b>views</div>
            <div className="card stat"><b>{sum('taps')}</b>taps</div>
            <div className="card stat"><b>{sum('tickets')}</b>ticket taps</div>
            <div className="card stat"><b>{money(s.revenue_cents)}</b>paid this month</div>
          </div>
          {s.promotions.length ? (
            <table>
              <thead><tr><th>Event</th><th>Type</th><th>Dates</th><th>Views</th><th>People</th><th>Taps</th><th>Ticket taps</th><th>Saves</th><th>Paid</th></tr></thead>
              <tbody>
                {s.promotions.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.event?.title}</b><div className="faint">{p.organization ?? p.contact_email}</div></td>
                    <td>{kindLabel(p)}</td>
                    <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(p.starts_on, false)} – {fmtDate(p.ends_on, false)}</td>
                    <td>{p.totals.views}</td><td>{p.totals.people}</td><td>{p.totals.taps}</td><td>{p.totals.tickets}</td><td>{p.totals.saves}</td>
                    <td>{p.payment_status === 'comped' ? 'Free' : money(p.price_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="card empty">No promotions ran this month.</div>}
        </>
      )}
    </div>
  );
}

/** A promotion with no payment: founding partners, community groups, make-goods. */
function AddFree({ packages, onClose }: { packages: Package[]; onClose: (done?: string) => void }) {
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<{ id: string; title: string; starts_at: string }[]>([]);
  const [event, setEvent] = useState<{ id: string; title: string; starts_at: string } | null>(null);
  const [pkg, setPkg] = useState(packages.find((x) => x.active)?.code ?? '');
  const [start, setStart] = useState(today());
  const [endOverride, setEndOverride] = useState('');
  const [f, setF] = useState({ contact_name: '', contact_email: '', organization: '' });
  const [me, setMe] = useState('');
  const [searched, setSearched] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Free promotions are usually your own: contact details default to you.
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.email ?? ''));
  }, []);

  useEffect(() => {
    if (q.trim().length < 2 || event) {
      setOptions([]);
      setSearched(false);
      return;
    }
    const t = setTimeout(async () => {
      const now = new Date().toISOString();
      const { data } = await supabase
        .from('events')
        .select('id, title, starts_at')
        .ilike('title', `%${q.trim()}%`)
        .eq('kind', 'event')
        .eq('status', 'scheduled')
        .is('duplicate_of', null)
        .or(`starts_at.gte.${now},ends_at.gt.${now}`)
        .order('starts_at')
        .limit(8);
      setOptions(data ?? []);
      setSearched(true);
    }, 250);
    return () => clearTimeout(t);
  }, [q, event]);

  // The run: the package's days from the start date, never past the event; you can end it earlier.
  const k = packages.find((x) => x.code === pkg);
  const eventDay = event ? new Date(event.starts_at).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' }) : null;
  const planned = k && eventDay ? [addDays(start, k.days - 1), eventDay].sort()[0] : null;
  const ends = endOverride && planned && endOverride <= planned && endOverride >= start ? endOverride : planned;
  const missing = !event ? 'Pick the event from the search results.' : !k ? 'Choose a Spotlight position.' : ends && ends < start ? 'The start date is after the event.' : '';

  const save = async () => {
    if (missing || !event || !k || !ends) return setErr(missing || 'Check the dates.');
    setBusy(true);
    setErr('');
    // The same limits as paid promotions: one event per Spotlight position at a time.
    const cap = k.kind === 'spot' ? 1 : k.kind === 'featured' ? 3 : 6;
    let taken = supabase.from('promotions').select('id', { count: 'exact', head: true })
      .eq('kind', k.kind).in('status', ['pending', 'approved']).lte('starts_on', ends).gte('ends_on', start);
    if (k.position) taken = taken.eq('position', k.position);
    const { count } = await taken;
    if ((count ?? 0) >= cap) {
      setBusy(false);
      return setErr(`${kindLabel(k)} is taken for some of those dates. Pick other dates or another position.`);
    }
    const { error } = await supabase.from('promotions').insert({
      kind: k.kind, position: k.position, package: k.code, price_cents: 0, status: 'approved', payment_status: 'comped', event_id: event.id,
      starts_on: start, ends_on: ends,
      contact_name: f.contact_name.trim() || 'Explore Dearborn',
      contact_email: f.contact_email.trim() || me,
      organization: f.organization.trim() || null,
      reviewed_at: new Date().toISOString(), review_note: 'Free (added in the portal)',
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onClose(`Added: ${k.label} for “${event.title}”, ${fmtDate(start, false)} – ${fmtDate(ends, false)}. Pull down on Discover in the app to see it.`);
  };

  return (
    <div className="drawer-bg" onClick={() => onClose()}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar"><h2 style={{ margin: 0 }}>Add a free promotion</h2><button className="btn small" onClick={() => onClose()}>Close</button></div>
        <p className="muted">No payment. For your own events, founding partners, community groups, or making up for a problem. It takes its Spotlight position like a paid one.</p>
        {err ? <div className="notice err">{err}</div> : null}
        <div className="form">
          <div className="field full">
            <label>Event</label>
            <input value={event ? event.title : q} onChange={(e) => { setEvent(null); setQ(e.target.value); }} placeholder="Type part of the event name" />
            {event ? (
              <div className="faint">
                {fmtDate(event.starts_at)} · <a href="#" onClick={(e) => { e.preventDefault(); setEvent(null); }}>change</a>
              </div>
            ) : null}
            {!event && options.length ? (
              <div className="card" style={{ padding: 6 }}>
                {options.map((o) => <button key={o.id} className="btn small" style={{ margin: 3 }} onClick={() => { setEvent(o); setEndOverride(''); }}>{o.title} · {fmtDate(o.starts_at, false)}</button>)}
              </div>
            ) : null}
            {!event && searched && !options.length ? (
              <div className="faint">No upcoming event matches. Promotions are for events in the app: add it under Events (or approve it in Submissions) first.</div>
            ) : null}
          </div>
          <div className="field">
            <label>Promotion</label>
            <select value={pkg} onChange={(e) => { setPkg(e.target.value); setEndOverride(''); }}>{packages.filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
          </div>
          <div className="field">
            <label>Starts</label>
            <input type="date" value={start} min={today()} max={eventDay ?? undefined} onChange={(e) => { setStart(e.target.value); setEndOverride(''); }} />
          </div>
          <div className="field">
            <label>Ends</label>
            <input type="date" value={ends ?? ''} min={start} max={planned ?? undefined} disabled={!planned} onChange={(e) => setEndOverride(e.target.value)} />
            <div className="faint">{planned ? `Up to ${k?.days} days, never past the event (${fmtDate(eventDay, false)}). You can end it earlier.` : 'Pick an event first.'}</div>
          </div>
          <div className="field"><label>Contact name (optional)</label><input value={f.contact_name} placeholder="Explore Dearborn" onChange={(e) => setF({ ...f, contact_name: e.target.value })} /></div>
          <div className="field"><label>Contact email (optional)</label><input type="email" value={f.contact_email} placeholder={me} onChange={(e) => setF({ ...f, contact_email: e.target.value })} /></div>
          <div className="field full"><label>Organization (optional)</label><input value={f.organization} onChange={(e) => setF({ ...f, organization: e.target.value })} /></div>
        </div>
        {event && ends && !missing ? (
          <div className="notice ok" style={{ marginTop: 12 }}>
            Runs {fmtDate(start, false)} – {fmtDate(ends, false)} in {k ? kindLabel(k) : ''}: that card at the top of Trending on Discover.
          </div>
        ) : null}
        {missing ? <p className="faint" style={{ marginTop: 12 }}>{missing}</p> : null}
        <button className="btn primary" style={{ marginTop: 12 }} disabled={!!missing || busy} onClick={save}>{busy ? 'Adding…' : 'Add promotion'}</button>
      </div>
    </div>
  );
}

function PriceDrawer({ packages, onClose }: { packages: Package[]; onClose: () => void }) {
  const [rows, setRows] = useState(packages.map((p) => ({ ...p, dollars: (p.price_cents / 100).toString() })));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    for (const r of rows) {
      const cents = Math.round(Number(r.dollars) * 100);
      if (!Number.isFinite(cents) || cents < 0) return setMsg({ ok: false, text: `Check the price for ${r.label}.` });
      const { error } = await supabase.from('promotion_packages').update({ price_cents: cents, active: r.active }).eq('code', r.code);
      if (error) return setMsg({ ok: false, text: errorText(error) });
    }
    setMsg({ ok: true, text: 'Saved. New requests use these prices right away; existing bookings keep their price.' });
  };
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar"><h2 style={{ margin: 0 }}>Prices</h2><button className="btn small" onClick={onClose}>Close</button></div>
        {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
        <table>
          <thead><tr><th>Promotion</th><th>Days</th><th>Price ($)</th><th>On sale</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.code}>
                <td>{r.label}</td>
                <td>{r.days}</td>
                <td><input value={r.dollars} inputMode="decimal" style={{ width: 90 }} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, dollars: e.target.value } : x)))} /></td>
                <td><input type="checkbox" checked={r.active} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn primary" style={{ marginTop: 12 }} onClick={save}>Save prices</button>
      </div>
    </div>
  );
}
