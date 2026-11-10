-- Which season list on Discover an event belongs to ("Christmas in Dearborn", "Summer in Dearborn"…).
-- Null: decided from its name. 'none': never in one. Set in the portal's event editor; imports never touch it.
alter table events add column if not exists season text
  check (season in ('none', 'christmas', 'thanksgiving', 'halloween', 'winter', 'valentine', 'spring', 'summer', 'fall', 'ramadan'));
