-- One listing per event: when a feed lists the same event on several dates (a show on Saturday and Sunday,
-- a weekly class), the import keeps one row whose sessions hold every date (ingest/src/lib/series.ts).
-- The row's own starts_at/ends_at are its next session, so feeds file it under its next date.
alter table events add column sessions jsonb;
comment on column events.sessions is
  'Every date of an event a feed lists more than once: [{starts_at, ends_at, all_day, status}], soonest first. Null for one-date events.';

-- Portal edits (overrides) can also set the dates, daily hours and ticket link.
create or replace function apply_event_corrections()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  c record;
  v jsonb;
  ev_id uuid;
  v_venue_id bigint;
  loc text;
  n integer := 0;
begin
  if auth.role() <> 'service_role' and not is_admin() then raise exception 'not allowed'; end if;
  for c in select * from event_corrections where status = 'approved' and field <> 'text' order by reviewed_at, id loop
    select id into ev_id from events where source_id = c.source_id and external_uid = c.external_uid;
    continue when ev_id is null;
    v := c.proposed_value;
    if c.field = 'location' then
      loc := (v ->> 'name') || ', ' || (v ->> 'address');
      insert into venues (name, address, match_key)
      values (v ->> 'name', v ->> 'address', venue_match_key(loc))
      on conflict (match_key) do update set name = excluded.name
      returning id into v_venue_id;
      update events set location_text = loc, venue_id = v_venue_id where id = ev_id;
    elsif c.field = 'url' then
      update events set url = v ->> 'url' where id = ev_id;
    elsif c.field = 'image' then
      update events set image_url = v ->> 'image_url', image_source = 'city', image_origin_url = v ->> 'origin' where id = ev_id;
    elsif c.field = 'time' then
      update events set starts_at = (v ->> 'starts_at')::timestamptz, ends_at = (v ->> 'ends_at')::timestamptz,
        all_day = coalesce((v ->> 'all_day')::boolean, false) where id = ev_id;
    elsif c.field = 'status' and v ->> 'status' in ('scheduled', 'cancelled') then
      update events set status = v ->> 'status' where id = ev_id;
    elsif c.field = 'override' then
      update events set
        title          = case when v ? 'title' then v ->> 'title' else title end,
        description    = case when v ? 'description' then v ->> 'description' else description end,
        title_ar       = case when v ? 'title_ar' then v ->> 'title_ar' else title_ar end,
        description_ar = case when v ? 'description_ar' then v ->> 'description_ar' else description_ar end,
        starts_at      = case when v ? 'starts_at' then (v ->> 'starts_at')::timestamptz else starts_at end,
        ends_at        = case when v ? 'ends_at' then (v ->> 'ends_at')::timestamptz else ends_at end,
        all_day        = case when v ? 'all_day' then (v ->> 'all_day')::boolean else all_day end,
        sessions       = case when v ? 'sessions' then v -> 'sessions' else sessions end,
        hours_text     = case when v ? 'hours_text' then v ->> 'hours_text' else hours_text end,
        ticket_url     = case when v ? 'ticket_url' then v ->> 'ticket_url' else ticket_url end,
        location_text  = case when v ? 'location_text' then v ->> 'location_text' else location_text end,
        category_id    = case when v ? 'category_id' then (v ->> 'category_id')::smallint else category_id end,
        price_text     = case when v ? 'price_text' then v ->> 'price_text' else price_text end,
        is_free        = case when v ? 'is_free' then (v ->> 'is_free')::boolean else is_free end,
        url            = case when v ? 'url' then v ->> 'url' else url end,
        image_url      = case when v ? 'image_url' then v ->> 'image_url' else image_url end,
        why            = case when v ? 'why' then v ->> 'why' else why end,
        why_ar         = case when v ? 'why_ar' then v ->> 'why_ar' else why_ar end,
        fun_fact       = case when v ? 'fun_fact' then v ->> 'fun_fact' else fun_fact end,
        fun_fact_ar    = case when v ? 'fun_fact_ar' then v ->> 'fun_fact_ar' else fun_fact_ar end,
        hidden         = case when v ? 'hidden' then (v ->> 'hidden')::boolean else hidden end,
        text_flags     = case when v ? 'description' then null else text_flags end
      where id = ev_id;
    end if;
    update event_corrections set event_id = ev_id where id = c.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
