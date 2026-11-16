/**
 * Check-ins at places (supabase/migrations/20261116000000_places_checkins.sql, 20261117000000_event_places.sql):
 * named points of interest across Dearborn, plus every event venue while an event is on there (added on their own
 * when an event is published). A visit counts after you've stayed a while; the exact rules live on the server and
 * are deliberately not spelled out in the app's copy. The app sends a location reading when the check-in screen
 * opens and about every 30 seconds while it's open; the server keeps only the result (never the location).
 */
import * as Location from 'expo-location';
import type { SFSymbol } from 'expo-symbols';

import { getLang } from '@/i18n';
import { supabase } from '@/lib/supabase';

export type PlaceKind = 'library' | 'museum' | 'park' | 'cafe' | 'treats' | 'landmark' | 'venue';
export type Place = {
  slug: string;
  name: string;
  name_ar: string;
  kind: PlaceKind;
  address: string;
  lat: number;
  lng: number;
  /** From your last reading to the edge of the property, or null without a location. */
  meters: number | null;
  visits: number;
  visited_today: boolean;
  /** The event on there now (event venues are only listed while one is). */
  event: { id: string; title: string } | null;
};
export type PingResult =
  | { state: 'far'; meters: number }
  | { state: 'started' | 'waiting'; seconds_left: number }
  | { state: 'done' | 'already' | 'closed' };

export const PLACE_ICON: Record<PlaceKind, SFSymbol> = {
  library: 'books.vertical.fill',
  museum: 'building.columns.fill',
  park: 'tree.fill',
  cafe: 'cup.and.saucer.fill',
  treats: 'birthday.cake.fill',
  landmark: 'star.fill',
  venue: 'ticket.fill',
};

/** Server rules (place_ping), used only to time the next reading; never shown. */
export const IN_RANGE_M = 15;
export const STAY_SECONDS = 300;

export const placeName = (p: Pick<Place, 'name' | 'name_ar'>) => (getLang() === 'ar' ? p.name_ar : p.name);

export type Fix = { lat: number; lng: number; acc: number | null };

/** Asks for location while the app is open (never in the background). Null if it's off or not allowed. */
export async function locate(ask = true): Promise<Fix | 'denied' | null> {
  const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (perm.status !== 'granted') return 'denied';
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy ?? null };
  } catch {
    return null;
  }
}

export async function getPlaces(fix?: Fix | null): Promise<Place[]> {
  const { data, error } = await supabase.rpc('nearby_places', { p_lat: fix?.lat ?? null, p_lng: fix?.lng ?? null });
  if (error) throw new Error(error.message);
  return (data ?? []) as Place[];
}

export async function pingPlace(slug: string, fix: Fix): Promise<PingResult> {
  const { data, error } = await supabase.rpc('place_ping', { p_place: slug, p_lat: fix.lat, p_lng: fix.lng, p_acc: fix.acc });
  if (error) throw Object.assign(new Error(error.message), { hint: error.hint ?? null });
  return data as PingResult;
}

/** "350 ft" or "1.2 mi" (US units: Dearborn). */
export function distanceLabel(m: number): string {
  const ft = m * 3.281;
  if (ft < 1000) return `${Math.max(10, Math.round(ft / 10) * 10)} ft`;
  return `${(m / 1609).toFixed(m < 16090 ? 1 : 0)} mi`;
}

/** Apple Maps directions to a place. */
export function directionsUrl(p: Pick<Place, 'lat' | 'lng' | 'name'>): string {
  return `https://maps.apple.com/?daddr=${p.lat},${p.lng}&q=${encodeURIComponent(p.name)}`;
}
