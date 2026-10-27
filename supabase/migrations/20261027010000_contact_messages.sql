-- The website's contact form (exploredearborn.com/contact). Messages are kept here so none are lost if the
-- email to the team doesn't arrive, and admins answer them from the portal.
create table contact_messages (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null,
  email       text not null,
  topic       text not null check (topic in ('general', 'correction', 'promote', 'account', 'partner', 'other')),
  message     text not null,
  page        text,
  lang        text not null default 'en' check (lang in ('en', 'ar')),
  status      text not null default 'new' check (status in ('new', 'done')),
  email_id    text,
  email_error text,
  handled_at  timestamptz
);
create index contact_messages_new on contact_messages (created_at desc) where status = 'new';

alter table contact_messages enable row level security;
create policy "admin read messages"   on contact_messages for select to authenticated using (is_admin());
create policy "admin update messages" on contact_messages for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete messages" on contact_messages for delete to authenticated using (is_admin());
grant select, update, delete on contact_messages to authenticated;

-- Only the contact edge function calls this (it also emails the team), so the anon key can't skip the email.
create or replace function submit_contact(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(trim(p ->> 'email'));
  v_id uuid;
begin
  if coalesce(trim(p ->> 'website'), '') <> '' then raise exception 'rejected'; end if;   -- honeypot field
  if length(trim(coalesce(p ->> 'name', ''))) not between 2 and 80 then raise exception 'name'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'email'; end if;
  if length(trim(coalesce(p ->> 'message', ''))) not between 10 and 4000 then raise exception 'message'; end if;
  -- Flood control: per email, and overall.
  if (select count(*) from contact_messages where email = v_email and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many';
  end if;
  if (select count(*) from contact_messages where created_at > now() - interval '1 hour') >= 40 then
    raise exception 'busy';
  end if;
  insert into contact_messages (name, email, topic, message, page, lang)
  values (trim(p ->> 'name'), v_email,
    case when p ->> 'topic' in ('general', 'correction', 'promote', 'account', 'partner', 'other') then p ->> 'topic' else 'general' end,
    trim(p ->> 'message'), left(nullif(trim(p ->> 'page'), ''), 300), case when p ->> 'lang' = 'ar' then 'ar' else 'en' end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function submit_contact(jsonb) from public, anon, authenticated;
grant execute on function submit_contact(jsonb) to service_role;
grant select, update on contact_messages to service_role;
