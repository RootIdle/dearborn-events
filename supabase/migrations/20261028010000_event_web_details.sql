-- What an event's own website adds to our listing (ingest/src/web-details.ts): opening hours, a companion app,
-- and a few good-to-know lines, in English and Arabic. Website, ticket link and price fill the existing columns.
--   details = { source_url, hours, hours_ar, app: { name, note, note_ar, ios_url, android_url } | null,
--               tips: text[], tips_ar: text[] }
alter table events
  add column details            jsonb,
  -- When the page was last read, and a fingerprint of it, so an unchanged page is never sent to Claude twice.
  add column details_checked_at timestamptz,
  add column details_page_hash  text;
