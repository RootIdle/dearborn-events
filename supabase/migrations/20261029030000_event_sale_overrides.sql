-- Portal edits can set when tickets go on sale (presale, public on-sale, online line), so admin-made and
-- corrected events show the same ticket timing as imported ones.
create or replace function apply_event_corrections()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  c record;
  v jsonb;
  ev_id uuid;
  v_venue_id bigint;
  loc text;
  nxt jsonb;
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
        presale_at     = case when v ? 'presale_at' then (v ->> 'presale_at')::timestamptz else presale_at end,
        on_sale_at     = case when v ? 'on_sale_at' then (v ->> 'on_sale_at')::timestamptz else on_sale_at end,
        sale_queue_at  = case when v ? 'sale_queue_at' then (v ->> 'sale_queue_at')::timestamptz else sale_queue_at end,
        sale_time_known = case when v ? 'sale_time_known' then (v ->> 'sale_time_known')::boolean else sale_time_known end,
        status         = case when v ->> 'status' in ('scheduled', 'cancelled') then v ->> 'status' else status end,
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
      -- Dates set in the portal: the event sits on the next one still to come (the last, once all have passed).
      if jsonb_typeof(v -> 'sessions') = 'array' and jsonb_array_length(v -> 'sessions') > 0 then
        select s into nxt from jsonb_array_elements(v -> 'sessions') s
        where coalesce(s ->> 'ends_at', s ->> 'starts_at')::timestamptz > now()
        order by (s ->> 'starts_at')::timestamptz limit 1;
        if nxt is null then
          select s into nxt from jsonb_array_elements(v -> 'sessions') s order by (s ->> 'starts_at')::timestamptz desc limit 1;
        end if;
        if nxt is not null then
          update events set starts_at = (nxt ->> 'starts_at')::timestamptz, ends_at = (nxt ->> 'ends_at')::timestamptz,
            all_day = coalesce((nxt ->> 'all_day')::boolean, false)
          where id = ev_id;
        end if;
      end if;
    end if;
    update event_corrections set event_id = ev_id where id = c.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
