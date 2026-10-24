-- An all-day event without an end time lasts its whole (Dearborn) day. Without one, the app treated it as
-- over the moment the day began, so it vanished from Discover and couldn't be promoted.
update events
set ends_at = (((starts_at at time zone 'America/Detroit')::date + 1)::timestamp at time zone 'America/Detroit')
where all_day and ends_at is null;
