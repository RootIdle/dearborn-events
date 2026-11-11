-- Host mode (docs/v2-spec 03): for an organizer's Owner, Editor and Door staff (and admins) on event day.
-- Scan a check-in code, post an update to people with an RSVP, set the live crowd level, moderate the wall.

-- A server-only secret for check-in codes. Never readable from the app.
create table app_secrets (key text primary key, value text not null);
alter table app_secrets enable row level security;
insert into app_secrets (key, value) values ('checkin', encode(extensions.gen_random_bytes(32), 'hex')) on conflict do nothing;

alter table events
  add column crowd_level smallint check (crowd_level between 1 and 5),
  add column crowd_at timestamptz;

/** Staff of the event's organizer (any org role), or an admin. Door staff only scan. */
create function host_role(p_event uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when is_admin() then 'owner'
    else (select m.org_role from org_members m join events e on e.organizer_id = m.organizer_id where e.id = p_event and m.user_id = auth.uid())
  end
$$;

/** An attendee's check-in code for an event: 8 characters, the same every time, checkable only by the server. */
create function checkin_code(p_user uuid, p_event uuid) returns text
language sql stable security definer set search_path = public, extensions as $$
  select upper(substr(encode(hmac(p_user::text || ':' || p_event::text, (select value from app_secrets where key = 'checkin'), 'sha256'), 'hex'), 1, 8))
$$;
revoke all on function checkin_code(uuid, uuid) from public, anon, authenticated;

/** My code for an event I'm going to (shown as a QR code and in large type). */
create function my_checkin_code(p_event uuid) returns text
language sql stable security definer set search_path = public as $$
  select checkin_code(auth.uid(), p_event)
  where exists (select 1 from saved_events where user_id = auth.uid() and event_id = p_event)
$$;

/** Door: check someone in by their code. Returns their username, or 'invalid' / 'already' / 'not_live'. */
create function host_check_in(p_event uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who uuid;
  st timestamptz := live_session(p_event);
  v venues;
begin
  if host_role(p_event) is null then raise exception 'not allowed'; end if;
  if st is null then return jsonb_build_object('result', 'not_live'); end if;
  select s.user_id into who from saved_events s
  where s.event_id = p_event and checkin_code(s.user_id, p_event) = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if who is null then return jsonb_build_object('result', 'invalid'); end if;
  insert into check_ins (user_id, event_id, session_start, method) values (who, p_event, st, 'ticket_scan')
  on conflict (user_id, event_id, session_start) do nothing;
  if not found then return jsonb_build_object('result', 'already', 'person', person_json(who)); end if;
  select vn.* into v from events e join venues vn on vn.id = e.venue_id where e.id = p_event;
  perform award_stamp(who, coalesce(v.neighborhood, (select neighborhood from venues where id = v.parent_id)));
  perform award_stamp(who, active_theme() ->> 'stamp_code');
  return jsonb_build_object('result', 'ok', 'person', person_json(who));
end $$;

/** Counter for the Scan tab: check-ins for today's session (starts at 0). */
create function host_summary(p_event uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when host_role(p_event) is null then null else jsonb_build_object(
    'role', host_role(p_event),
    'checked_in', (select count(*) from check_ins where event_id = p_event and session_start = live_session(p_event)),
    'going', (select count(*) from saved_events where event_id = p_event and status = 'going'),
    'live', live_session(p_event) is not null,
    'crowd_level', (select crowd_level from events where id = p_event and crowd_at > now() - interval '3 hours'),
    'wall', event_wall(p_event, 50)
  ) end
$$;

/** Update: a pinned wall post plus a notification to everyone with an RSVP (counts toward their social cap). */
create function host_post_update(p_event uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid; ev events;
begin
  if host_role(p_event) not in ('owner', 'editor') then raise exception 'not allowed'; end if;
  if length(trim(coalesce(p_body, ''))) not between 2 and 280 then raise exception 'Keep updates between 2 and 280 characters.'; end if;
  if text_problem(p_body) then raise exception 'Please keep it friendly. That wording isn’t allowed.'; end if;
  if (select count(*) from posts where event_id = p_event and author_id = auth.uid() and scope = 'event_wall' and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Three updates an hour at most.';
  end if;
  select * into ev from events where id = p_event;
  insert into posts (author_id, scope, event_id, body, pinned) values (auth.uid(), 'event_wall', p_event, trim(p_body), true);
  for u in select user_id from saved_events where event_id = p_event loop
    perform add_activity(u, 'organizer_update', 'social',
      jsonb_build_object('event', jsonb_build_object('id', ev.id, 'title', ev.title, 'title_ar', ev.title_ar), 'body', trim(p_body)),
      '/events/' || p_event);
  end loop;
end $$;

create function host_set_crowd(p_event uuid, p_level int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if host_role(p_event) not in ('owner', 'editor') then raise exception 'not allowed'; end if;
  update events set crowd_level = p_level, crowd_at = now() where id = p_event;
end $$;

/** Wall moderation by the host: pin, unpin, hide. */
create function host_moderate(p_post uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare ev uuid;
begin
  select event_id into ev from posts where id = p_post and scope = 'event_wall';
  if ev is null or host_role(ev) not in ('owner', 'editor') then raise exception 'not allowed'; end if;
  update posts set
    pinned = case p_action when 'pin' then true when 'unpin' then false else pinned end,
    moderation_state = case when p_action = 'hide' then 'removed' else moderation_state end
  where id = p_post;
end $$;

/** Events I can host: my organizations' events from yesterday on (admins: today's). */
create function my_host_events() returns setof uuid
language sql stable security definer set search_path = public as $$
  select e.id from events e
  where e.review_status = 'published' and e.status = 'scheduled'
    and (e.organizer_id in (select organizer_id from org_members where user_id = auth.uid()))
    and coalesce(e.ends_at, e.starts_at) > now() - interval '1 day'
  order by e.starts_at limit 30
$$;

-- The pin function from the social migration: organizers through org_members, admins always.
create or replace function pin_post(p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform host_moderate(p_post, case when p_on then 'pin' else 'unpin' end);
end $$;

do $$
declare f text;
begin
  foreach f in array array['my_checkin_code(uuid)', 'host_check_in(uuid, text)', 'host_summary(uuid)', 'host_post_update(uuid, text)',
                           'host_set_crowd(uuid, int)', 'host_moderate(uuid, text)', 'my_host_events()', 'host_role(uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
