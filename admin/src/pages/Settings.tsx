import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';

type Tab = 'users' | 'admins' | 'security' | 'activity';

export function SettingsPage({ email }: { email: string }) {
  const [tab, setTab] = useState<Tab>('users');
  return (
    <>
      <div className="head">
        <div>
          <h1>Settings</h1>
          <p className="muted">People, admins, security and a record of every admin change.</p>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 18 }}>
        {(['users', 'admins', 'security', 'activity'] as Tab[]).map((t) => (
          <button key={t} className={`btn${tab === t ? ' primary' : ''}`} onClick={() => setTab(t)}>
            {{ users: 'App users', admins: 'Admins', security: 'Security', activity: 'Activity log' }[t]}
          </button>
        ))}
      </div>
      {tab === 'users' && <Users />}
      {tab === 'admins' && <Admins me={email} />}
      {tab === 'security' && <Security />}
      {tab === 'activity' && <Activity />}
    </>
  );
}

type User = {
  id: string;
  email: string;
  username: string | null;
  last_active_at: string | null;
  display_name: string | null;
  show_attendance: boolean | null;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
  saves: number;
  likes: number;
  is_admin: boolean;
  total: number;
};

const PAGE = 50;

function Users() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<User[] | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_users', { p_search: q.trim() || null, p_limit: PAGE, p_offset: page * PAGE });
    if (error) setMsg({ ok: false, text: errorText(error) });
    setRows((data as User[]) ?? []);
  }, [q, page]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
    setMsg(null);
    const { error } = await fn();
    setMsg(error ? { ok: false, text: errorText(error) } : { ok: true, text: ok });
    setEditing(null);
    load();
  };

  const total = rows?.[0]?.total ?? 0;
  const banned = (u: User) => !!u.banned_until && Date.parse(u.banned_until) > Date.now();
  return (
    <>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
      <div className="toolbar">
        <input placeholder="Search by email or name" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        <span className="faint">{total} account{total === 1 ? '' : 's'}</span>
      </div>
      {rows && !rows.length ? <div className="card empty">No accounts match.</div> : null}
      {rows?.length ? (
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th>Username</th>
              <th>Joined</th>
              <th>Last active</th>
              <th>Saves / Likes</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td>
                  <b>{u.email}</b>
                  <div>
                    {u.is_admin ? <span className="tag">Admin</span> : null}
                    {banned(u) ? <span className="tag red">Banned until {fmtDate(u.banned_until, false)}</span> : null}
                    {u.show_attendance === false ? <span className="tag amber">Hidden from attendee lists</span> : null}
                  </div>
                </td>
                <td>{u.username ? `@${u.username}` : <span className="faint">–</span>}</td>
                <td>{fmtDate(u.created_at, false)}</td>
                <td>{u.last_active_at ? fmtDate(u.last_active_at) : u.last_sign_in_at ? <span className="faint">signed in {fmtDate(u.last_sign_in_at, false)}</span> : <span className="faint">never</span>}</td>
                <td>{u.saves} / {u.likes}</td>
                <td>
                  <button className="btn small" onClick={() => setEditing(u)}>Manage</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {total > PAGE ? (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="faint">Page {page + 1} of {Math.ceil(total / PAGE)}</span>
          <button className="btn small" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      ) : null}

      {editing ? (
        <ManageUser
          user={editing}
          onClose={() => setEditing(null)}
          onSave={(name, show) => act(async () => { const a = await supabase.rpc('admin_set_username', { p_user: editing.id, p_name: name }); if (a.error) return a; return supabase.rpc('admin_update_user_profile', { p_user: editing.id, p_display_name: editing.display_name, p_show_attendance: show }); }, 'Profile updated.')}
          onBan={(days) => act(() => supabase.rpc('admin_set_user_ban', { p_user: editing.id, p_days: days }), days === null ? 'Ban lifted.' : `Banned for ${days} days and signed out.`)}
          onDelete={() => act(() => supabase.rpc('admin_delete_user', { p_user: editing.id }), 'Account deleted.')}
        />
      ) : null}
    </>
  );
}

function ManageUser({
  user,
  onClose,
  onSave,
  onBan,
  onDelete,
}: {
  user: User;
  onClose: () => void;
  onSave: (name: string, show: boolean) => void;
  onBan: (days: number | null) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(user.username ?? '');
  const [show, setShow] = useState(user.show_attendance !== false);
  const [days, setDays] = useState('30');
  const banned = !!user.banned_until && Date.parse(user.banned_until) > Date.now();
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar">
          <div>
            <h1 style={{ fontSize: 22 }}>{user.email}</h1>
            <span className="faint">Joined {fmtDate(user.created_at, false)} · {user.saves} saves · {user.likes} likes</span>
          </div>
          <button className="btn" onClick={onClose}>Close</button>
        </div>

        <div className="card" style={{ marginBottom: 14 }}>
          <h2>Public profile</h2>
          <div className="form">
            <div className="field full">
              <label>Username (reserved names can be assigned here; leave blank to clear)</label>
              <input value={name} placeholder="username" onChange={(e) => setName(e.target.value.toLowerCase())} />
            </div>
            <label className="check full">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show on attendee lists
            </label>
          </div>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={() => onSave(name, show)}>Save profile</button>
        </div>

        <div className="card" style={{ marginBottom: 14 }}>
          <h2>Access</h2>
          {banned ? (
            <>
              <p>Banned until {fmtDate(user.banned_until)}.</p>
              <button className="btn" onClick={() => onBan(null)}>Lift the ban</button>
            </>
          ) : (
            <div className="row">
              <select value={days} onChange={(e) => setDays(e.target.value)} className="btn">
                <option value="1">1 day</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="36500">Permanently</option>
              </select>
              <button className="btn danger" disabled={user.is_admin} onClick={() => confirm(`Ban ${user.email}? They’ll be signed out.`) && onBan(Number(days))}>Ban</button>
              {user.is_admin ? <span className="faint">Admins can’t be banned; remove them as an admin first.</span> : null}
            </div>
          )}
        </div>

        <div className="card">
          <h2>Delete account</h2>
          <p className="muted">Permanently removes the account, profile, saves and likes.</p>
          <button className="btn danger" disabled={user.is_admin} onClick={() => confirm(`Permanently delete ${user.email}? This can’t be undone.`) && onDelete()}>
            Delete account
          </button>
        </div>
      </div>
    </div>
  );
}

type Admin = { email: string; added_by: string | null; created_at: string; has_account: boolean; mfa_enrolled: boolean };

function Admins({ me }: { me: string }) {
  const [rows, setRows] = useState<Admin[]>([]);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_admins');
    if (error) setMsg({ ok: false, text: errorText(error) });
    setRows((data as Admin[]) ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    const { error } = await supabase.rpc('admin_add_admin', { p_email: email });
    setMsg(error ? { ok: false, text: errorText(error) } : { ok: true, text: `${email} can now sign in to the portal (after setting up two-step sign in).` });
    if (!error) setEmail('');
    load();
  };

  const remove = async (e: string) => {
    if (!confirm(`Remove ${e} as an admin?`)) return;
    const { error } = await supabase.rpc('admin_remove_admin', { p_email: e });
    setMsg(error ? { ok: false, text: errorText(error) } : { ok: true, text: `${e} is no longer an admin.` });
    load();
  };

  return (
    <>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
      <div className="card" style={{ marginBottom: 14 }}>
        <h2>Add an admin</h2>
        <p className="muted">They sign in with an email code, then must set up an authenticator app before they can see or change anything.</p>
        <div className="row">
          <input className="btn" style={{ minWidth: 300, textAlign: 'left' }} type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn primary" disabled={!email.includes('@')} onClick={add}>Add admin</button>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Email</th>
            <th>Two-step sign in</th>
            <th>Added</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.email}>
              <td>
                <b>{a.email}</b> {a.email === me.toLowerCase() ? <span className="tag">You</span> : null}
              </td>
              <td>{a.mfa_enrolled ? <span className="tag green">Set up</span> : a.has_account ? <span className="tag amber">Not set up yet</span> : <span className="tag amber">Hasn’t signed in yet</span>}</td>
              <td className="faint">{fmtDate(a.created_at, false)}{a.added_by ? ` by ${a.added_by}` : ''}</td>
              <td>{a.email !== me.toLowerCase() ? <button className="btn small danger" onClick={() => remove(a.email)}>Remove</button> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Security() {
  const [factors, setFactors] = useState<{ id: string; friendly_name?: string; created_at: string }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data }) => setFactors((data?.totp ?? []).filter((f) => f.status === 'verified')));
  }, []);

  return (
    <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
      <div className="card">
        <h2>Two-step sign in</h2>
        <p className="muted">Required for every admin. Your authenticator app:</p>
        <ul>
          {factors.map((f) => (
            <li key={f.id}>
              {f.friendly_name ?? 'Authenticator app'} <span className="faint">added {fmtDate(f.created_at, false)}</span>
            </li>
          ))}
        </ul>
        <p className="faint">Lost your phone? Another admin can’t reset this for you; contact Supabase support or reset it from the Supabase dashboard (Authentication → Users).</p>
      </div>
      <div className="card">
        <h2>Sessions</h2>
        <p className="muted">Signs this account out on every device and browser, including this one.</p>
        {msg ? <div className="notice ok">{msg}</div> : null}
        <button
          className="btn danger"
          onClick={async () => {
            if (!confirm('Sign out everywhere?')) return;
            await supabase.auth.signOut({ scope: 'global' });
            setMsg('Signed out everywhere.');
          }}>
          Sign out everywhere
        </button>
        <p className="faint" style={{ marginTop: 12 }}>The portal also signs you out after 30 minutes without activity.</p>
      </div>
    </div>
  );
}

type Audit = { id: number; at: string; actor: string | null; action: string; target: string; target_id: string | null; details: Record<string, unknown> | null };

function Activity() {
  const [rows, setRows] = useState<Audit[]>([]);
  useEffect(() => {
    supabase.from('admin_audit').select('*').order('at', { ascending: false }).limit(200).returns<Audit[]>().then(({ data }) => setRows(data ?? []));
  }, []);

  const summary = (a: Audit) => {
    const d = a.details ?? {};
    const name = (d.title ?? d.name ?? d.email ?? '') as string;
    const fields = a.action === 'update' ? Object.keys(d).filter((k) => !['updated_at', 'seen_at'].includes(k)).join(', ') : '';
    return [name, fields && `changed ${fields}`].filter(Boolean).join(' · ');
  };

  return rows.length ? (
    <table>
      <thead>
        <tr>
          <th>When</th>
          <th>Who</th>
          <th>What</th>
          <th>Details</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id}>
            <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(a.at)}</td>
            <td>{a.actor}</td>
            <td>
              <span className="tag">{a.action.replace('_', ' ')}</span> {a.target.replace('_', ' ')}
            </td>
            <td className="faint">{summary(a)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <div className="card empty">No admin activity yet.</div>
  );
}
