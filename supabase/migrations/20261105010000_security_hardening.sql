-- Security audit fixes (2026-11-05).

-- 1. Private columns on public tables. Anyone could read a business's contact email and a placement's price
--    and Stripe session id. Nothing outside the service role uses them, so the public roles (and signed-in
--    users, admins included, who never read them) now get every column except those.
revoke select on businesses from anon, authenticated;
grant select (id, name, tagline, description, logo_url, image_url, website, phone, address, category, created_at, tagline_ar)
  on businesses to anon, authenticated;
revoke select on featured_placements from anon, authenticated;
grant select (id, business_id, slot, starts_on, ends_on, status, headline, cta_label, cta_url, created_at, headline_ar)
  on featured_placements to anon, authenticated;

-- 2. Placement stats: anyone could add any number of impressions or taps to any business placement. Nothing
--    writes them anymore (paid promotions count through log_promotion(), which checks the promotion is live).
drop policy if exists "log placement events" on placement_events;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'placement_events' and cmd = 'INSERT' loop
    execute format('drop policy %I on placement_events', p.policyname);
  end loop;
end $$;
revoke insert on placement_events from anon, authenticated;

-- 3. Events hidden in the portal (moderation) were still readable by id, and their /e/ share page still
--    showed. Merged duplicates stay readable, so old links and saves to them keep working.
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'events' and cmd = 'SELECT' and 'public' = any (roles) loop
    execute format('drop policy %I on events', p.policyname);
  end loop;
end $$;
create policy "public read" on events for select using (not hidden or duplicate_of is not null);

-- 4. Organizer photo folders: cap how many files one account can upload in a day (each is up to 5 MB),
--    so an account can't fill the bucket. Ten events a day × four photos, plus retries.
create or replace function organizer_upload_ok()
returns boolean language sql stable security definer set search_path = public, storage as $$
  select (select count(*) from storage.objects
          where bucket_id = 'submissions' and name like 'user/' || auth.uid()::text || '/%' and created_at > now() - interval '1 day') < 60;
$$;
revoke all on function organizer_upload_ok() from public, anon;
grant execute on function organizer_upload_ok() to authenticated;
drop policy if exists "organizer photo upload" on storage.objects;
create policy "organizer photo upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and name ~ ('^user/' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$') and organizer_upload_ok());
