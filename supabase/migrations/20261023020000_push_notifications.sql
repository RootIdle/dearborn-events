-- Push notifications: opt-in preferences per device, change snapshots, a send log and admin announcements.
-- Sending happens in ingest/src/notify.ts (Expo Push API), after each import.

-- ---------------------------------------------------------------------------
-- Devices that opted in. Keyed by Expo push token; linked to the app's device id (for guest likes)
-- and to the account when signed in (for saves and RSVPs).
-- ---------------------------------------------------------------------------

alter table push_tokens
  add column user_id    uuid references auth.users (id) on delete set null,
  add column device_id  text,
  add column enabled    boolean not null default true,
  add column prefs      jsonb not null default '{"new_events": true, "updates": true, "reminders": true, "lang": "en"}',
  add column updated_at timestamptz not null default now();
create index push_tokens_user_idx on push_tokens (user_id) where enabled;
create index push_tokens_device_idx on push_tokens (device_id) where enabled;
-- (RLS is already on with no policies: clients only go through the functions below.)

drop function if exists register_push_token(text, text);

-- Turn notifications on (or update preferences) for this device.
create or replace function register_push_token(p_token text, p_platform text, p_device_id text, p_prefs jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_prefs jsonb := jsonb_build_object(
    'new_events', coalesce((p_prefs ->> 'new_events')::boolean, true),
    'updates', coalesce((p_prefs ->> 'updates')::boolean, true),
    'reminders', coalesce((p_prefs ->> 'reminders')::boolean, true),
    'lang', case when p_prefs ->> 'lang' = 'ar' then 'ar' else 'en' end);
begin
  if p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]{10,80}\]$' or p_platform not in ('ios', 'android') then raise exception 'invalid push token'; end if;
  if p_device_id is null or p_device_id !~ '^[a-z0-9-]{8,64}$' then raise exception 'invalid device id'; end if;
  insert into push_tokens (token, platform, device_id, user_id, prefs, enabled)
  values (p_token, p_platform, p_device_id, auth.uid(), v_prefs, true)
  on conflict (token) do update set
    platform = excluded.platform, device_id = excluded.device_id, user_id = coalesce(auth.uid(), push_tokens.user_id),
    prefs = excluded.prefs, enabled = true, last_seen_at = now(), updated_at = now();
end;
$$;

-- Turn notifications off for this device (keeps nothing that could be sent to).
create or replace function unregister_push_token(p_token text)
returns void language sql volatile security definer set search_path = public as $$
  update push_tokens set enabled = false, updated_at = now() where token = p_token;
$$;

revoke all on function register_push_token(text, text, text, jsonb), unregister_push_token(text) from public;
grant execute on function register_push_token(text, text, text, jsonb), unregister_push_token(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Change detection. notify.ts compares each upcoming event with the last state it told people about,
-- after the whole import has settled (the importer rewrites rows and re-applies fixes on every run).
-- ---------------------------------------------------------------------------

alter table events add column notify_snapshot jsonb;

-- Every notification sent: never send the same one twice.
create table notification_log (
  id         bigserial primary key,
  token      text not null,
  kind       text not null check (kind in ('new_events', 'update', 'reminder', 'announcement')),
  event_id   uuid references events (id) on delete set null,
  dedupe_key text not null,      -- e.g. 'reminder:<event>', 'update:<event>:<snapshot hash>', 'new_events:<day>'
  title      text,
  body       text,
  status     text not null default 'sent' check (status in ('sent', 'error')),
  error      text,
  sent_at    timestamptz not null default now(),
  unique (token, dedupe_key)
);
create index notification_log_sent_idx on notification_log (sent_at desc);
alter table notification_log enable row level security;
create policy "admin read" on notification_log for select to authenticated using (is_admin());

-- Bot state (e.g. when new events were last announced).
create table notify_state (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
alter table notify_state enable row level security;

-- Announcements written in the admin portal, sent on the next notify run.
create table push_announcements (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text,
  title      text not null check (length(title) between 3 and 60),
  body       text not null check (length(body) between 3 and 180),
  event_id   uuid references events (id) on delete set null,
  audience   text not null default 'new_events' check (audience in ('new_events', 'all')),
  status     text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'cancelled')),
  sent_count integer,
  sent_at    timestamptz
);
alter table push_announcements enable row level security;
create policy "admin all" on push_announcements for all to authenticated using (is_admin()) with check (is_admin());
create trigger audit_admin_changes after insert or update or delete on push_announcements for each row execute function audit_row();

-- Subscriber counts for the portal.
create or replace function admin_push_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'devices', (select count(*) from push_tokens where enabled),
    'new_events', (select count(*) from push_tokens where enabled and (prefs ->> 'new_events')::boolean),
    'updates', (select count(*) from push_tokens where enabled and (prefs ->> 'updates')::boolean),
    'reminders', (select count(*) from push_tokens where enabled and (prefs ->> 'reminders')::boolean),
    'sent_7d', (select count(*) from notification_log where status = 'sent' and sent_at > now() - interval '7 days'),
    'errors_7d', (select count(*) from notification_log where status = 'error' and sent_at > now() - interval '7 days')
  );
end;
$$;
revoke all on function admin_push_stats() from public, anon;
grant execute on function admin_push_stats() to authenticated;
