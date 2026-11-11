// Duplicate detection for ingestion and imports.
// Match = same normalized title + same local start date + venues within 1 km (or same venue id, or either venue unknown).

export interface Candidate {
  id?: string;
  title: string;
  start_date: string;          // 'YYYY-MM-DD' local
  venue_id?: string | null;
  lat?: number | null;
  lng?: number | null;
}

const STOP = new Set(['the', 'a', 'an', 'and', 'at', 'of', 'in', 'dearborn', 'specials']);

export function normalizeTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ًͯ-ٟ]/g, '') // Latin accents and Arabic diacritics
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\([^)]*\)/g, ' ')                   // "(Dearborn Specials)"
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter(w => w && !STOP.has(w))
    .join(' ');
}

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371, toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function sameVenue(a: Candidate, b: Candidate): boolean {
  if (a.venue_id && b.venue_id && a.venue_id === b.venue_id) return true;
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) return distanceKm(a.lat, a.lng, b.lat, b.lng) <= 1;
  return true; // unknown location: let title + date decide, a reviewer confirms
}

export function isDuplicate(a: Candidate, b: Candidate): boolean {
  return a.start_date === b.start_date && normalizeTitle(a.title) === normalizeTitle(b.title) && sameVenue(a, b);
}

export function findDuplicate<T extends Candidate>(incoming: Candidate, existing: T[]): T | undefined {
  return existing.find(e => isDuplicate(incoming, e));
}
