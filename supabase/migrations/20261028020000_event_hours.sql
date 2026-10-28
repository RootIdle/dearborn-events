-- Daily opening hours of a long run listed as one all-day event (an exhibit open "9:30 AM – 5 PM" every day),
-- from the venue's own listing (ingest/src/sources/thf.ts). The app shows it under When and on cards.
alter table events add column hours_text text;
