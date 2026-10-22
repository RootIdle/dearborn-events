import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';

import { AlertsPage } from './pages/Alerts';
import { Dashboard } from './pages/Dashboard';
import { EventsPage } from './pages/Events';
import { PromotionsPage } from './pages/Promotions';
import { ReviewPage } from './pages/Review';
import { errorText, supabase } from './supabase';

const PAGES = { dashboard: 'Dashboard', review: 'Review queue', events: 'Events', promotions: 'Promotions', alerts: 'City alerts' } as const;
export type PageKey = keyof typeof PAGES;

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [admin, setAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    supabase.rpc('is_admin').then(({ data }) => setAdmin(!!data));
  }, [session]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  if (admin === null) return null;
  if (!admin) {
    return (
      <div className="login">
        <div className="card">
          <h2>Not an admin account</h2>
          <p className="muted">{session.user.email} isn’t on the admin list.</p>
          <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
    );
  }
  return <Shell email={session.user.email ?? ''} />;
}

function Shell({ email }: { email: string }) {
  const [page, setPage] = useState<PageKey>(() => (location.hash.slice(1) as PageKey) in PAGES ? (location.hash.slice(1) as PageKey) : 'dashboard');
  const [pending, setPending] = useState(0);

  const go = (p: PageKey) => {
    location.hash = p;
    setPage(p);
  };

  const refreshPending = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('event_corrections').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('event_candidates').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    setPending((a.count ?? 0) + (b.count ?? 0));
  }, []);

  useEffect(() => {
    refreshPending();
  }, [refreshPending, page]);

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
        {page === 'review' && <ReviewPage onChange={refreshPending} />}
        {page === 'events' && <EventsPage />}
        {page === 'promotions' && <PromotionsPage />}
        {page === 'alerts' && <AlertsPage />}
      </main>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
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

  return (
    <div className="login">
      <form
        className="card"
        onSubmit={(ev) => {
          ev.preventDefault();
          run(async () => {
            if (!sent) {
              // Signing in proves the email; admin rights come only from the admins table.
              const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() });
              if (error) throw error;
              setSent(true);
            } else {
              const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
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
        <button className="btn primary" disabled={busy}>
          {sent ? 'Sign in' : 'Email me a code'}
        </button>
        {sent ? (
          <button type="button" className="btn" onClick={() => setSent(false)}>
            Use a different email
          </button>
        ) : null}
      </form>
    </div>
  );
}
