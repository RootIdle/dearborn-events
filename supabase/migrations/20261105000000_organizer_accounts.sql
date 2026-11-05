-- Organizer accounts. Submitting an event now needs an account (exploredearborn.com/submit: email + 6-digit
-- code) with a name and phone on file. Every submission still waits for an admin to approve it, and each one
-- carries a proof link (the event on the organizer's website, Facebook or Instagram) so we can confirm it's real.

-- ---------------------------------------------------------------------------
-- Profiles: who is submitting. Written only through save_submitter_profile(), so `blocked` stays admin-only.
-- ---------------------------------------------------------------------------
create table submitter_profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  full_name    text not null,
  phone        text not null,
  organization text,
  website      text,
  blocked      boolean not null default false,   -- set by an admin; a blocked account can't submit
  agreed_at    timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table submitter_profiles enable row level security;
create policy "own profile" on submitter_profiles for select to authenticated using (user_id = auth.uid());
create policy "admin all" on submitter_profiles for all to authenticated using (is_admin()) with check (is_admin());
create trigger audit_admin_changes after insert or update or delete on submitter_profiles for each row execute function audit_row();

create or replace function save_submitter_profile(p jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_name text := trim(coalesce(p ->> 'full_name', ''));
  v_phone text := trim(coalesce(p ->> 'phone', ''));
  v_org text := nullif(trim(coalesce(p ->> 'organization', '')), '');
  v_site text := nullif(trim(coalesce(p ->> 'website', '')), '');
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'Please add your full name.'; end if;
  -- A real number: 10 to 15 digits, written any common way.
  if length(regexp_replace(v_phone, '\D', '', 'g')) not between 10 and 15 or v_phone !~ '^\+?[0-9 ().-]+$' then
    raise exception 'Please add a phone number we can reach you at.';
  end if;
  if length(coalesce(v_org, '')) > 140 then raise exception 'The organization name is too long.'; end if;
  if v_site is not null and (v_site !~ '^https?://' or length(v_site) > 500) then raise exception 'The website must start with http:// or https://.'; end if;
  if coalesce((p ->> 'agree')::boolean, false) is not true and not exists (select 1 from submitter_profiles where user_id = auth.uid()) then
    raise exception 'Please agree to the terms.';
  end if;
  insert into submitter_profiles (user_id, full_name, phone, organization, website)
  values (auth.uid(), v_name, v_phone, v_org, v_site)
  on conflict (user_id) do update set full_name = excluded.full_name, phone = excluded.phone, organization = excluded.organization,
    website = excluded.website, updated_at = now();
end;
$$;
revoke all on function save_submitter_profile(jsonb) from public, anon;
grant execute on function save_submitter_profile(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Submissions: everything an admin fills in, plus the proof link.
-- ---------------------------------------------------------------------------
alter table event_submissions
  add column phone       text,
  add column proof_url   text,            -- where the event is announced (website, Facebook or Instagram post)
  add column ticket_url  text,
  add column is_free     boolean,
  add column sessions    jsonb,           -- several dates: [{starts_at, ends_at, all_day}], earliest first
  add column image_paths text[],          -- more photos, after the main one (image_path)
  add column feedback    text;            -- a note to the organizer, shown on their submit page (review_note stays private)
alter table event_submissions drop constraint event_submissions_status_check;
alter table event_submissions add constraint event_submissions_status_check check (status in ('pending', 'approved', 'rejected', 'withdrawn'));
create index event_submissions_user_idx on event_submissions (user_id, created_at desc);

create or replace function submit_organizer_event(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_prof submitter_profiles;
  v_email text;
  v_photo text := '^user/' || v_uid::text || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$';
  v_dates jsonb := coalesce(p -> 'dates', '[]'::jsonb);
  v_sessions jsonb := '[]'::jsonb;
  v_d jsonb;
  v_s timestamptz;
  v_e timestamptz;
  v_free boolean := coalesce((p ->> 'is_free')::boolean, false);
  v_price text := nullif(trim(coalesce(p ->> 'price_text', '')), '');
  v_proof text := nullif(trim(coalesce(p ->> 'proof_url', '')), '');
  v_url text := nullif(trim(coalesce(p ->> 'url', '')), '');
  v_ticket text := nullif(trim(coalesce(p ->> 'ticket_url', '')), '');
  v_image text := nullif(trim(coalesce(p ->> 'image_path', '')), '');
  v_more text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'image_paths', '[]'::jsonb))), '{}');
  v_cat smallint;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Please sign in again.'; end if;
  select * into v_prof from submitter_profiles where user_id = v_uid;
  if not found then raise exception 'Please finish your account details first.'; end if;
  if v_prof.blocked then raise exception 'This account can’t submit events. Email hello@exploredearborn.com if you think that’s a mistake.'; end if;
  select lower(email) into v_email from auth.users where id = v_uid;

  if coalesce((p ->> 'confirm')::boolean, false) is not true then raise exception 'Please confirm the details are accurate.'; end if;
  if length(trim(coalesce(p ->> 'title', ''))) not between 3 and 140 then raise exception 'Please add the event name (3 to 140 characters).'; end if;
  if length(trim(coalesce(p ->> 'description', ''))) < 80 then raise exception 'Please tell people more about the event (at least a few sentences).'; end if;
  if length(p ->> 'description') > 4000 then raise exception 'The description is too long (4,000 characters at most).'; end if;
  if length(trim(coalesce(p ->> 'venue_name', ''))) not between 2 and 140 then raise exception 'Please add where it is.'; end if;
  if length(trim(coalesce(p ->> 'address', ''))) not between 5 and 200 then raise exception 'Please add the full address.'; end if;
  if length(coalesce(p ->> 'organization', '')) > 140 then raise exception 'The organization name is too long.'; end if;
  select id into v_cat from categories
  where id = nullif(p ->> 'category_id', '')::smallint and slug not in ('government', 'city-services', 'elections', 'food-help');
  if v_cat is null then raise exception 'Please pick a category.'; end if;
  if not v_free and (v_price is null or length(v_price) > 60) then raise exception 'Please add the price, or mark it free.'; end if;

  -- The proof link is required; the others are optional. All must be web links.
  if v_proof is null then raise exception 'Please add a link that shows the event is real (your website, a Facebook or Instagram post).'; end if;
  if v_proof !~* '^https?://[^/\s]+\.[^/\s]+' or length(v_proof) > 500 then raise exception 'The proof link must be a full web address starting with https://.'; end if;
  if v_proof ~* '^https?://([^/]*\.)?exploredearborn\.com' then raise exception 'The proof link must be the event’s own page or post, not ours.'; end if;
  if v_url is not null and (v_url !~* '^https?://' or length(v_url) > 500) then raise exception 'The event link must start with http:// or https://.'; end if;
  if v_ticket is not null and (v_ticket !~* '^https?://' or length(v_ticket) > 500) then raise exception 'The ticket link must start with http:// or https://.'; end if;

  -- Photos: a main one is required, up to three more; all uploaded by this account.
  if v_image is null or v_image !~ v_photo then raise exception 'Please add a photo or flyer for the event.'; end if;
  if array_length(v_more, 1) > 3 then raise exception 'Up to four photos, please.'; end if;
  if exists (select 1 from unnest(v_more) m where m !~ v_photo) then raise exception 'invalid photo'; end if;

  -- Dates: 1 to 30, each in the next year, ends after starts.
  if jsonb_typeof(v_dates) <> 'array' or jsonb_array_length(v_dates) = 0 then raise exception 'Please add the date.'; end if;
  if jsonb_array_length(v_dates) > 30 then raise exception 'Up to 30 dates, please. For a daily run, add the first and last day and the hours in the description.'; end if;
  for v_d in select value from jsonb_array_elements(v_dates) loop
    begin
      v_s := (v_d ->> 'starts_at')::timestamptz;
      v_e := nullif(v_d ->> 'ends_at', '')::timestamptz;
    exception when others then raise exception 'Please check the dates and times.';
    end;
    if v_s is null or v_s < now() - interval '1 day' or v_s > now() + interval '400 days' then raise exception 'Each date must be within the next year.'; end if;
    if v_e is not null and v_e <= v_s then raise exception 'Each end time must be after its start.'; end if;
    v_sessions := v_sessions || jsonb_build_object('starts_at', v_s, 'ends_at', v_e, 'all_day', coalesce((v_d ->> 'all_day')::boolean, false));
  end loop;
  select jsonb_agg(x.v order by x.v ->> 'starts_at') into v_sessions from jsonb_array_elements(v_sessions) as x(v);

  -- Flood control: per account, and overall.
  if (select count(*) from event_submissions where user_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You’ve sent several events today. Please try again tomorrow, or email hello@exploredearborn.com.';
  end if;
  if (select count(*) from event_submissions where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We’re getting a lot of submissions right now. Please try again in an hour.';
  end if;

  insert into event_submissions (submitter_name, submitter_email, phone, organization, title, description, starts_at, ends_at, all_day,
    sessions, venue_name, address, category_id, price_text, is_free, url, ticket_url, proof_url, image_path, image_paths, user_id, via)
  values (v_prof.full_name, v_email, v_prof.phone, coalesce(nullif(trim(p ->> 'organization'), ''), v_prof.organization),
    trim(p ->> 'title'), trim(p ->> 'description'),
    (v_sessions -> 0 ->> 'starts_at')::timestamptz, nullif(v_sessions -> 0 ->> 'ends_at', '')::timestamptz, (v_sessions -> 0 ->> 'all_day')::boolean,
    case when jsonb_array_length(v_sessions) > 1 then v_sessions end,
    trim(p ->> 'venue_name'), trim(p ->> 'address'), v_cat, case when v_free then 'Free' else v_price end, v_free,
    v_url, v_ticket, v_proof, v_image, nullif(v_more, '{}'), v_uid, case when p ->> 'via' = 'app' then 'app' else 'web' end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function submit_organizer_event(jsonb) from public, anon;
grant execute on function submit_organizer_event(jsonb) to authenticated;

-- The organizer's own list: status and our note to them (never the private review note).
create or replace function my_submissions()
returns table (id uuid, created_at timestamptz, status text, title text, starts_at timestamptz, venue_name text, feedback text, event_id uuid)
language sql stable security definer set search_path = public as $$
  select s.id, s.created_at, s.status, s.title, s.starts_at, s.venue_name, s.feedback, s.event_id
  from event_submissions s where s.user_id = auth.uid() order by s.created_at desc limit 100;
$$;
revoke all on function my_submissions() from public, anon;
grant execute on function my_submissions() to authenticated;

create or replace function withdraw_submission(p_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  update event_submissions set status = 'withdrawn', reviewed_at = now()
  where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'That submission can’t be withdrawn.'; end if;
end;
$$;
revoke all on function withdraw_submission(uuid) from public, anon;
grant execute on function withdraw_submission(uuid) to authenticated;

-- The old no-account form is retired; anything it already sent stays in the queue.
revoke execute on function submit_event(jsonb) from anon, authenticated;

-- Photos: each account uploads into its own folder of the private bucket and can see only its own.
drop policy if exists "submit flyer" on storage.objects;
create policy "organizer photo upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and name ~ ('^user/' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'));
create policy "organizer photo read" on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and name like 'user/' || auth.uid()::text || '/%');
