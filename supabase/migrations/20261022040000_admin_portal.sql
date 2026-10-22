-- Admin portal (exploredearborn.com/admin): who counts as an admin, what admins may change,
-- hidden events, portal edits that survive imports, and corrections applied in SQL.

-- ---------------------------------------------------------------------------
-- Admins: signed-in users whose (verified, via email code) address is listed here.
-- ---------------------------------------------------------------------------

create table admins (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table admins enable row level security;   -- managed in SQL only

insert into admins (email) values ('hello@exploredearborn.com'), ('alhassanw@gmail.com') on conflict do nothing;

create or replace function is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
grant execute on function is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Hidden events (removed from the app without deleting what an import would bring back)
-- ---------------------------------------------------------------------------

alter table events add column hidden boolean not null default false;

-- Events added in the portal. Imports never touch this source.
insert into sources (slug, name, kind) values ('admin', 'Explore Dearborn', 'manual') on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- What admins may change (everyone else keeps the public read policies)
-- ---------------------------------------------------------------------------

create policy "admin write" on events for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin write" on venues for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin write" on businesses for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on featured_placements for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on alerts for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on event_corrections for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all" on event_candidates for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin read" on instagram_accounts for select to authenticated using (is_admin());
create policy "admin read" on placement_events for select to authenticated using (is_admin());

create policy "admin upload" on storage.objects for insert to authenticated with check (bucket_id = 'event-images' and is_admin());
create policy "admin update" on storage.objects for update to authenticated using (bucket_id = 'event-images' and is_admin());

-- Sponsor numbers were readable by anyone through this view; admins only now.
revoke all on placement_stats from anon, authenticated;

create or replace function admin_placement_stats()
returns table (placement_id uuid, impressions bigint, unique_viewers bigint, taps bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query select s.placement_id, s.impressions, s.unique_viewers, s.taps from placement_stats s;
end;
$$;
grant execute on function admin_placement_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Corrections: 'override' holds portal edits to imported events (re-applied after every import).
-- Applying moves into SQL so the portal and the importer share one implementation.
-- ---------------------------------------------------------------------------

alter table event_corrections drop constraint event_corrections_field_check;
alter table event_corrections add constraint event_corrections_field_check
  check (field in ('location', 'url', 'image', 'time', 'text', 'override'));

-- Same normalization as normalizeText() in ingest/src/lib/normalize.ts, so venues never duplicate.
create or replace function venue_match_key(s text)
returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    replace(lower(s), '&', ' and '), '[''’]', '', 'g'), '[^a-z0-9]+', ' ', 'g'), '\m(the|a|an)\M', ' ', 'g'), '\s+', ' ', 'g'));
$$;

create or replace function apply_event_corrections()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  c record;
  v jsonb;
  ev_id uuid;
  venue_id bigint;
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
      returning id into venue_id;
      update events set location_text = loc, venue_id = apply_event_corrections.venue_id where id = ev_id;
    elsif c.field = 'url' then
      update events set url = v ->> 'url' where id = ev_id;
    elsif c.field = 'image' then
      update events set image_url = v ->> 'image_url', image_source = 'city', image_origin_url = v ->> 'origin' where id = ev_id;
    elsif c.field = 'time' then
      update events set starts_at = (v ->> 'starts_at')::timestamptz, ends_at = (v ->> 'ends_at')::timestamptz,
        all_day = coalesce((v ->> 'all_day')::boolean, false) where id = ev_id;
    elsif c.field = 'override' then
      update events set
        title          = case when v ? 'title' then v ->> 'title' else title end,
        description    = case when v ? 'description' then v ->> 'description' else description end,
        title_ar       = case when v ? 'title_ar' then v ->> 'title_ar' else title_ar end,
        description_ar = case when v ? 'description_ar' then v ->> 'description_ar' else description_ar end,
        starts_at      = case when v ? 'starts_at' then (v ->> 'starts_at')::timestamptz else starts_at end,
        ends_at        = case when v ? 'ends_at' then (v ->> 'ends_at')::timestamptz else ends_at end,
        all_day        = case when v ? 'all_day' then (v ->> 'all_day')::boolean else all_day end,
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
grant execute on function apply_event_corrections() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Hidden events stay out of the Top 10 and Picked for you.
-- ---------------------------------------------------------------------------

create or replace function trending_events(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns setof events language sql stable set search_path = public as $$
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, trending_score(e) as score
    from events e
    left join categories c on c.id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.starts_at < p_to
      and (e.starts_at >= p_from or e.ends_at > p_from)
      and coalesce(c.slug, '') not in ('government', 'city-services', 'elections', 'food-help')
    order by lower(e.title), e.starts_at
  ) x
  order by x.score desc, (x.ev).starts_at
  limit p_limit;
$$;

create or replace function events_for_you(p_from timestamptz, p_to timestamptz, p_limit int default 10)
returns setof events language sql stable set search_path = public as $$
  with likes as (
    select e.category_id, count(*) as n
    from saved_events s join events e on e.id = s.event_id
    where s.user_id = auth.uid() and e.category_id is not null
    group by e.category_id
  )
  select (x.ev).* from (
    select distinct on (lower(e.title)) e as ev, l.n, trending_score(e) as score
    from events e
    join likes l on l.category_id = e.category_id
    where e.status = 'scheduled'
      and e.duplicate_of is null
      and not e.hidden
      and e.starts_at >= p_from and e.starts_at < p_to
      and not exists (select 1 from saved_events s where s.event_id = e.id and s.user_id = auth.uid())
    order by lower(e.title), e.starts_at
  ) x
  order by x.n desc, x.score desc, (x.ev).starts_at
  limit p_limit;
$$;
