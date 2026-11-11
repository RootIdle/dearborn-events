// One link format for push, email and SMS. The same path works as a Universal Link / App Link
// and as the web fallback page when the app is not installed.

export type Route =
  | { screen: 'event'; id: string; notice?: 'changed' }
  | { screen: 'plan'; id: string }
  | { screen: 'post'; id: string }
  | { screen: 'collection'; key: string }
  | { screen: 'home' };

const ID = /^[A-Za-z0-9-]{1,64}$/;

export function buildLink(appDomain: string, r: Route): string {
  const base = `https://${appDomain}`;
  switch (r.screen) {
    case 'event': return `${base}/events/${encodeURIComponent(r.id)}${r.notice ? `?notice=${r.notice}` : ''}`;
    case 'plan': return `${base}/plans/${encodeURIComponent(r.id)}`;
    case 'post': return `${base}/posts/${encodeURIComponent(r.id)}`;
    case 'collection': return `${base}/collections/${encodeURIComponent(r.key)}`;
    case 'home': return `${base}/`;
  }
}

// Returns null for links from another domain or malformed ids; the app then opens Home.
export function parseLink(appDomain: string, link: string): Route | null {
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== appDomain) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length === 0) return { screen: 'home' };
  if (parts.length !== 2 || !ID.test(parts[1])) return null;
  const [kind, id] = parts;
  if (kind === 'events') return u.searchParams.get('notice') === 'changed' ? { screen: 'event', id, notice: 'changed' } : { screen: 'event', id };
  if (kind === 'plans') return { screen: 'plan', id };
  if (kind === 'posts') return { screen: 'post', id };
  if (kind === 'collections') return { screen: 'collection', key: id };
  return null;
}

export interface PushPayload {
  title: string;
  body: string;
  link: string;
  type: string;
  notification_id: string;
}

export function pushPayload(p: PushPayload) {
  return { aps: { alert: { title: p.title, body: p.body } }, link: p.link, type: p.type, notification_id: p.notification_id };
}
