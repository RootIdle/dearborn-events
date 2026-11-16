/**
 * A photo for every event: its own, or (until the nightly import stores one) the same CC0 stock photo for its
 * category that the import uses (ingest/src/catalog.ts STOCK_IMAGES). A series always gets the same one.
 */
import type { EventItem } from '@/lib/api';

const STOCK: Record<string, string[]> = {
  entertainment: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Cheering_concertgoers_(Unsplash).jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Front_row_audience_(Unsplash).jpg?width=1000',
  ],
  festivals: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Farmer%27s_Market_Produce_(Unsplash).jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Produce%2C_Farmers%27_Market_-_Twickenham_-_London%2C_UK_-_DSC07025.jpg?width=1000',
  ],
  'arts-culture': [
    'https://commons.wikimedia.org/wiki/Special:FilePath/789_art_museum_(Unsplash).jpg?width=1000',
  ],
  family: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Children_playing_by_the_map_(Unsplash).jpg?width=1000',
  ],
  'sports-rec': [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Wanna_play%3F_(Unsplash).jpg?width=1000',
  ],
  library: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Library_Books_Bookshelves_(Unsplash).jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Smiling_in_the_library_(Unsplash).jpg?width=1000',
  ],
  seniors: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Coffee_in_Montreal_(Unsplash).jpg?width=1000',
  ],
  community: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Golden_park_trees_(Unsplash).jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Autumn_park_path_(Unsplash).jpg?width=1000',
  ],
  'faith-culture': [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Golden_park_trees_(Unsplash).jpg?width=1000',
  ],
  'food-help': [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Produce%2C_Farmers%27_Market_-_Twickenham_-_London%2C_UK_-_DSC07025.jpg?width=1000',
  ],
  elections: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Arnaud_Jaegers_2017-05-07_(Unsplash).jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/UK_Polling_Booth_2011.JPG?width=1000',
  ],
  'city-services': [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Dearborn%2C_Michigan_skyline.jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Metro_Detroit_from_Dearborn_2022.jpg?width=1000',
  ],
  government: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Large_meeting_room_(Unsplash).jpg?width=1000',
    'https://commons.wikimedia.org/wiki/Special:FilePath/Chairs_in_a_meeting_room_(Unsplash).jpg?width=1000',
  ],
  default: [
    'https://commons.wikimedia.org/wiki/Special:FilePath/Dearborn%2C_Michigan_skyline.jpg?width=1000',
  ],
};

/** The event's photo, or its category's stock photo. */
export function photoOf(e: Pick<EventItem, 'image_url' | 'title'> & { category?: { slug: string } | null }): string {
  if (e.image_url) return e.image_url;
  const list = STOCK[e.category?.slug ?? ''] ?? STOCK.default;
  const key = e.title.toLowerCase().replace(/[^a-z]+/g, '');
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}
