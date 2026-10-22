-- Typo check: words in an event's description that aren't real words (e.g. "rometheus") hold the
-- description back until reviewed. The app hides the description while text_flags is non-empty.

alter table events add column text_flags text[];

-- 'text' proposals list the suspect words; approving one means "these words are fine for this event".
alter table event_corrections drop constraint event_corrections_field_check;
alter table event_corrections add constraint event_corrections_field_check check (field in ('location', 'url', 'image', 'time', 'text'));
