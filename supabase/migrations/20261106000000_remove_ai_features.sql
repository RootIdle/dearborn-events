-- Automated reading and translation are gone (Instagram drafts, Arabic auto-translation, event website reader).
-- Arabic text and event details already saved stay; the portal edits them by hand.

-- Instagram drafts: never used (no drafts, no events from them). The trigger goes with the table.
drop table if exists event_candidates;
drop function if exists publish_event_candidate();
drop table if exists instagram_accounts;
-- The Instagram source row (nothing points at it; if something ever did, it's kept rather than failing here).
do $$
begin
  delete from sources where slug = 'instagram';
exception when foreign_key_violation then null;
end $$;

-- Bookkeeping that only those jobs used. (events.source_post_url stays for now: app builds up to 10 still
-- request it, and a missing column would fail their event queries. It is always empty; drop it once every
-- installed build is past 10.)
alter table events
  drop column if exists translation_source,
  drop column if exists details_checked_at,
  drop column if exists details_page_hash;
