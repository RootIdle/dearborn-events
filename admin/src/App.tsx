import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';

import { AlertsPage } from './pages/Alerts';
import { Dashboard } from './pages/Dashboard';
import { InsightsPage } from './pages/Insights';
import { MessagesPage } from './pages/Messages';
import { NotificationsPage } from './pages/Notifications';
import { SubmissionsPage } from './pages/Submissions';
import { EventsPage } from './pages/Events';
import { PromotionsPage } from './pages/Promotions';
import { ReviewPage } from './pages/Review';
import { ModerationPage } from './pages/Moderation';
import { SettingsPage } from './pages/Settings';
import { countUpcomingQueue } from './queue';
import { errorText, supabase } from './supabase';

const PAGES = { dashboard: 'Dashboard', insights: 'Insights', review: 'Review queue', moderation: 'Circle moderation', submissions: 'Submissions', messages: 'Messages', events: 'Events', promotions: 'Promotions', alerts: 'City alerts', notifications: 'Notifications', settings: 'Settings' } as const;
export type PageKey = keyof typeof PAGES;

/** Signed out after this long without activity in any open portal tab. */
const IDLE_MS = 4 * 60 * 60_000;
/** Last activity, shared by every portal tab (an idle tab must not sign out one in use). */
const ACTIVE_KEY = 'explore-dearborn-admin-active';

function lastActive(): number {
  try {
    return Number(localStorage.getItem(ACTIVE_KEY)) || Date.now();
  } catch {
    return Date.now();
  }
}

function markActive() {
  try {
    localStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {
    // Storage blocked: this tab's own timer still applies.
  }
}

type Status = { listed: boolean; mfa: boolean };

/**
 * Three gates, all enforced by the database (the UI only mirrors them):
 * 1. a signed-in account (email code), 2. on the admin list, 3. a second factor (authenticator app).
 */
export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      // A fresh sign-in starts the idle clock over (the last visit may be hours ago).
      if (e === 'SIGNED_IN') markActive();
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshStatus = useCallback(() => {
    supabase.rpc('admin_status').then(({ data }) => setStatus((data as Status) ?? { listed: false, mfa: false }));
  }, []);

  useEffect(() => {
    if (session) refreshStatus();
    else setStatus(null);
  }, [session, refreshStatus]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  if (!status) return null;
  if (!status.listed) {
    return (
      <Centered>
        <h2>Not an admin account</h2>
        <p className="muted">{session.user.email} isn’t on the admin list.</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </Centered>
    );
  }
  if (!status.mfa) return <SecondFactor onDone={refreshStatus} />;
  return <Shell email={session.user.email ?? ''} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="login">
      <div className="card">{children}</div>
    </div>
  );
}

function Shell({ email }: { email: string }) {
  const initial = location.hash.slice(1);
  const [page, setPage] = useState<PageKey>(initial in PAGES ? (initial as PageKey) : 'dashboard');
  const [pending, setPending] = useState(0);
  const [submitted, setSubmitted] = useState(0);
  const [messages, setMessages] = useState(0);

  const go = (p: PageKey) => {
    location.hash = p;
    setPage(p);
  };

  const refreshPending = useCallback(async () => {
    // Past events' fixes don't count: they wait in the queue's Past events section.
    const [q, c, r, pr, pe] = await Promise.all([
      countUpcomingQueue(),
      supabase.from('alerts').select('id', { count: 'exact', head: true }).is('reviewed_at', null).gte('expires_at', new Date().toISOString()),
      supabase.from('events').select('id', { count: 'exact', head: true }).not('removed_at', 'is', null).gte('starts_at', new Date().toISOString()),
      supabase.rpc('admin_post_reports'),
      supabase.from('events').select('id', { count: 'exact', head: true }).eq('review_status', 'pending_review'),
    ]);
    setPending(q.fixes + (c.count ?? 0) + (r.count ?? 0) + ((pr.data as unknown[] | null)?.length ?? 0) + (pe.count ?? 0));
    const s = await supabase.from('event_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    setSubmitted(s.count ?? 0);
    const m = await supabase.from('contact_messages').select('id', { count: 'exact', head: true }).eq('status', 'new');
    setMessages(m.count ?? 0);
  }, []);

  useEffect(() => {
    refreshPending();
  }, [refreshPending, page]);

  // Idle sign-out: after IDLE_MS with no activity in any tab, including time the portal was closed.
  useEffect(() => {
    if (Date.now() - lastActive() > IDLE_MS) {
      supabase.auth.signOut();
      return;
    }
    markActive();
    let last = 0;
    const onActivity = () => {
      // At most one write every 30 seconds while working.
      if (Date.now() - last < 30_000) return;
      last = Date.now();
      markActive();
    };
    const check = setInterval(() => {
      if (Date.now() - lastActive() > IDLE_MS) supabase.auth.signOut();
    }, 60_000);
    const events = ['mousedown', 'mousemove', 'keydown', 'input', 'scroll', 'touchstart', 'focus'];
    // Capture, so scrolling inside the editor drawer counts too.
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
    return () => {
      clearInterval(check);
      events.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
    };
  }, []);

  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}icon.png`} alt="" style={{ borderRadius: 9 }} />
          <div>
            Explore Dearborn
            <small>Admin</small>
          </div>
        </div>
        {(Object.keys(PAGES) as PageKey[]).map((k) => (
          <button key={k} className={page === k ? 'on' : ''} onClick={() => go(k)}>
            {PAGES[k]}
            {k === 'review' && pending > 0 ? <span className="count">{pending}</span> : null}
            {k === 'submissions' && submitted > 0 ? <span className="count">{submitted}</span> : null}
            {k === 'messages' && messages > 0 ? <span className="count">{messages}</span> : null}
          </button>
        ))}
        <div className="foot">
          {email}
          <br />
          <button onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </nav>
      <main className="main">
        {page === 'dashboard' && <Dashboard go={go} />}
        {page === 'insights' && <InsightsPage />}
        {page === 'review' && <ReviewPage onChange={refreshPending} />}
        {page === 'moderation' && <ModerationPage />}
        {page === 'submissions' && <SubmissionsPage onChange={refreshPending} />}
        {page === 'messages' && <MessagesPage onChange={refreshPending} />}
        {page === 'events' && <EventsPage />}
        {page === 'promotions' && <PromotionsPage />}
        {page === 'alerts' && <AlertsPage />}
        {page === 'notifications' && <NotificationsPage />}
        {page === 'settings' && <SettingsPage email={email} />}
      </main>
    </div>
  );
}

function useRun() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useRun();

  return (
    <div className="login">
      <form
        className="card"
        onSubmit={(ev) => {
          ev.preventDefault();
          run(async () => {
            const address = email.trim().toLowerCase();
            if (!sent) {
              // Signing in proves the email; admin rights also need the admin list and a second factor.
              const { error } = await supabase.auth.signInWithOtp({ email: address });
              if (error) throw error;
              setSent(true);
            } else {
              const { error } = await supabase.auth.verifyOtp({ email: address, token: code.trim(), type: 'email' });
              if (error) throw error;
            }
          });
        }}>
        <img src={`${import.meta.env.BASE_URL}mark.png`} alt="Explore Dearborn" />
        <h1>Admin sign in</h1>
        {error ? <div className="notice err">{error}</div> : null}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={sent} required />
        </div>
        {sent ? (
          <div className="field">
            <label htmlFor="code">6-digit code from your email</label>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
          </div>
        ) : null}
        <button className="btn primary" disabled={busy}>{sent ? 'Continue' : 'Email me a code'}</button>
        {sent ? (
          <button type="button" className="btn" onClick={() => setSent(false)}>Use a different email</button>
        ) : null}
      </form>
    </div>
  );
}

/** Step 2: an authenticator app code. First time: scan a QR code to set it up. */
function SecondFactor({ onDone }: { onDone: () => void }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const { busy, error, run } = useRun();
  // Start setup once (React runs effects twice in development, and two enrollments would collide).
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run(async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const verified = data.totp.find((f) => f.status === 'verified');
      if (verified) {
        setFactorId(verified.id);
        return;
      }
      // Clear half-finished setups, then start a new one.
      for (const f of data.all.filter((x) => x.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data: e, error: enErr } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Explore Dearborn admin ${new Date().toISOString().slice(0, 10)}` });
      if (enErr) throw enErr;
      setFactorId(e.id);
      setEnroll({ qr: e.totp.qr_code, secret: e.totp.secret });
    });
  }, []);

  return (
    <div className="login">
      <form
        className="card"
        onSubmit={(ev) => {
          ev.preventDefault();
          run(async () => {
            if (!factorId) return;
            const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
            if (error) throw error;
            onDone();
          });
        }}>
        <h1>{enroll ? 'Set up two-step sign in' : 'Two-step sign in'}</h1>
        {enroll ? (
          <>
            <p className="muted">Scan this with an authenticator app (Google Authenticator, 1Password, Authy…). You’ll enter a code from it every time you sign in.</p>
            <img src={enroll.qr} alt="QR code for your authenticator app" style={{ width: 200, height: 200, background: '#fff', borderRadius: 12, justifySelf: 'center' }} />
            <p className="faint">Can’t scan? Enter this key: <code style={{ userSelect: 'all' }}>{enroll.secret}</code></p>
          </>
        ) : (
          <p className="muted">Enter the 6-digit code from your authenticator app.</p>
        )}
        {error ? <div className="notice err">{error}</div> : null}
        <div className="field">
          <label htmlFor="totp">Code from your app</label>
          <input id="totp" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
        </div>
        <button className="btn primary" disabled={busy || !factorId}>Verify</button>
        <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </form>
    </div>
  );
}
