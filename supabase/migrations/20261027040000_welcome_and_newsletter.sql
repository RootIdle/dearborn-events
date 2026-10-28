-- A welcome email for every new account (functions/welcome-email, called by the app after the first
-- sign-in), and a weekly newsletter with the best events of the week (functions/newsletter).
-- Account holders get the newsletter unless they turn it off (app: Notifications → Weekly email) or use the
-- unsubscribe link in any issue. Waitlist emails are never used for it (that list was promised one email).

alter table profiles
  add column welcomed_at       timestamptz,
  add column newsletter        boolean not null default true,
  add column newsletter_token  uuid not null default gen_random_uuid();
create unique index profiles_newsletter_token on profiles (newsletter_token);

-- Accounts that existed before this count as welcomed, so they don't get a welcome out of the blue.
update profiles set welcomed_at = now() where welcomed_at is null;

create table newsletter_issues (
  id          bigserial primary key,
  week_of     date not null unique,       -- the Monday (Dearborn time) of the week it covers
  subject     text not null,
  event_ids   uuid[] not null,
  sent_count  integer not null default 0,
  status      text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
alter table newsletter_issues enable row level security;
create policy "admin read issues" on newsletter_issues for select to authenticated using (is_admin());

-- Who gets this week's issue: opted-in accounts with an email, for the newsletter function only.
create or replace function newsletter_recipients()
returns table (email text, first_name text, token uuid, lang text)
language sql stable security definer set search_path = public, auth as $$
  select u.email, p.first_name, p.newsletter_token,
         coalesce((select t.prefs ->> 'lang' from push_tokens t where t.user_id = p.id order by t.last_seen_at desc limit 1), 'en')
  from profiles p join auth.users u on u.id = p.id
  -- Apple's private relay addresses forward to the person's inbox, so they're included. Not Apple's review account.
  where p.newsletter and u.email is not null and u.email <> 'appreview@exploredearborn.com';
$$;
revoke all on function newsletter_recipients() from public, anon, authenticated;
grant execute on function newsletter_recipients() to service_role;

-- One-click unsubscribe from the link in an issue (no sign-in needed; the token is the key).
create or replace function newsletter_unsubscribe(p_token uuid)
returns boolean language sql volatile security definer set search_path = public as $$
  with u as (update profiles set newsletter = false where newsletter_token = p_token returning 1)
  select exists (select 1 from u);
$$;
revoke all on function newsletter_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function newsletter_unsubscribe(uuid) to service_role;
