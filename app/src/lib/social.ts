/**
 * Friends and the social layer (docs/v2-spec 02 §11). Filled in by the social milestone; until then every
 * lookup is empty, so screens show their empty states and never placeholder people.
 */
import type { FriendsGoing } from '@/components/event-card';

export async function getFriendsGoing(_eventIds: string[]): Promise<Map<string, FriendsGoing>> {
  return new Map();
}
