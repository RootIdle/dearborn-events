/**
 * One link format for push, email, SMS and Activity (docs/v2-spec 02 §10, app/src/shared/deep-links.ts):
 *   /events/{id}            Event detail          /events/{id}?notice=changed  with the "changed" banner
 *   /plans/{id}             Crew Plan             /posts/{id}                  Circle with that post
 *   /collections/{key}      Season or holiday     /circle /me /activity        tabs and screens
 * Full https links on the app domain work too. Anything else opens Home.
 */
import { router } from 'expo-router';

import { App } from '@/constants/app';
import { parseLink, type Route } from '@/shared/deep-links';

const DOMAIN = App.appDomain;

/** A relative path or full link → the route it names (null: unknown, go Home). */
export function routeFor(link: string): Route | { screen: 'tab'; path: '/circle' | '/me' | '/activity' | '/city' | '/map' } | null {
  const full = link.startsWith('/') ? `https://${DOMAIN}${link}` : link;
  try {
    const u = new URL(full);
    if (['/circle', '/me', '/activity', '/city', '/map', '/plan'].includes(u.pathname)) return { screen: 'tab', path: (u.pathname === '/plan' ? '/circle' : u.pathname) as '/circle' };
  } catch {
    return null;
  }
  return parseLink(DOMAIN, full);
}

/** Opens the screen a link names, with Home underneath so Back works. */
export function openLink(link: string) {
  const r = routeFor(link);
  if (!r) {
    router.navigate('/');
    return;
  }
  switch (r.screen) {
    case 'event':
      router.push({ pathname: '/event/[id]', params: r.notice ? { id: r.id, notice: r.notice } : { id: r.id } });
      return;
    case 'plan':
      router.push({ pathname: '/plans/[id]', params: { id: r.id } });
      return;
    case 'post':
      router.push({ pathname: '/posts/[id]', params: { id: r.id } });
      return;
    case 'collection':
      router.push({ pathname: '/collections/[key]', params: { key: r.key } });
      return;
    case 'tab':
      router.navigate(r.path);
      return;
    default:
      router.navigate('/');
  }
}
