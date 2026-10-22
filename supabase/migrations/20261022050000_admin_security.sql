-- Admin hardening + user management + audit log.
--   * Admin = a listed, confirmed, non-banned account that signed in with two factors (aal2).
--     The email is read from auth.users (not the JWT), and both factors are required.
--   * Every admin write is recorded in admin_audit.
--   * Settings: manage admins and app users through checked functions (auth.users is never exposed).

-- ---------------------------------------------------------------------------
-- Who is an admin
-- ---------------------------------------------------------------------------

alter table admins add column added_by text;

-- Listed on the admin list, with a confirmed email and not banned (one factor so far).
create or replace function is_listed_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from auth.users u join public.admins a on a.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until < now())
  );
$$;

-- Full admin: listed AND signed in with a second factor (authenticator app) this session.
create or replace function is_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select is_listed_admin() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

-- What the portal needs to know to show the right screen.
create or replace function admin_status()
returns jsonb language sql stable security definer set search_path = public, auth as $$
  select jsonb_build_object('listed', is_listed_admin(), 'mfa', coalesce(auth.jwt() ->> 'aal', '') = 'aal2');
$$;

revoke all on function is_listed_admin(), admin_status() from public, anon;
grant execute on function is_listed_admin(), admin_status() to authenticated;

-- ---------------------------------------------------------------------------
-- Audit log: every change an admin makes, who made it and when.
-- ---------------------------------------------------------------------------

create table admin_audit (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      text,              -- admin email
  action     text not null,     -- insert / update / delete / or a named action
  target     text not null,     -- table or area
  target_id  text,
  details    jsonb
);
create index admin_audit_at_idx on admin_audit (at desc);
alter table admin_audit enable row level security;
create policy "admin read" on admin_audit for select to authenticated using (is_admin());

create or replace function audit(p_action text, p_target text, p_target_id text, p_details jsonb)
returns void language sql volatile security definer set search_path = public, auth as $$
  insert into admin_audit (actor, action, target, target_id, details)
  values ((select email from auth.users where id = auth.uid()), p_action, p_target, p_target_id, p_details);
$$;
revoke all on function audit(text, text, text, jsonb) from public, anon, authenticated;

-- Row changes on admin-managed tables, made by a signed-in user (imports run as the service role).
create or replace function audit_row()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  perform audit(lower(tg_op), tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', ''),
    case when tg_op = 'UPDATE' then
      (select jsonb_object_agg(k, to_jsonb(new) -> k) from jsonb_object_keys(to_jsonb(new)) k where to_jsonb(new) -> k is distinct from to_jsonb(old) -> k)
    when tg_op = 'INSERT' then to_jsonb(new) else to_jsonb(old) end);
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['events', 'businesses', 'featured_placements', 'alerts', 'event_corrections', 'event_candidates', 'venues'] loop
    execute format('create trigger audit_admin_changes after insert or update or delete on %I for each row execute function audit_row()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Settings: admins
-- ---------------------------------------------------------------------------

create or replace function admin_list_admins()
returns table (email text, added_by text, created_at timestamptz, has_account boolean, mfa_enrolled boolean)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query
    select a.email, a.added_by, a.created_at, u.id is not null,
      exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
    from admins a left join auth.users u on lower(u.email) = a.email
    order by a.created_at;
end;
$$;

create or replace function admin_add_admin(p_email text)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare e text := lower(trim(p_email));
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  insert into admins (email, added_by) values (e, (select email from auth.users where id = auth.uid())) on conflict do nothing;
  perform audit('add_admin', 'admins', e, null);
end;
$$;

create or replace function admin_remove_admin(p_email text)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare e text := lower(trim(p_email));
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if e = lower((select email from auth.users where id = auth.uid())) then raise exception 'You can’t remove yourself.'; end if;
  if (select count(*) from admins) <= 1 then raise exception 'There must be at least one admin.'; end if;
  delete from admins where email = e;
  perform audit('remove_admin', 'admins', e, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings: app users
-- ---------------------------------------------------------------------------

create or replace function admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, display_name text, show_attendance boolean, created_at timestamptz, last_sign_in_at timestamptz,
               banned_until timestamptz, saves bigint, likes bigint, is_admin boolean, total bigint)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query
    with matched as (
      select u.* from auth.users u left join profiles p on p.id = u.id
      where p_search is null or p_search = ''
         or u.email ilike '%' || p_search || '%' or p.display_name ilike '%' || p_search || '%'
    )
    select m.id, m.email::text, p.display_name, p.show_attendance, m.created_at, m.last_sign_in_at, m.banned_until,
      (select count(*) from saved_events s where s.user_id = m.id),
      (select count(*) from event_likes l where l.user_id = m.id),
      exists (select 1 from admins a where a.email = lower(m.email)),
      (select count(*) from matched)
    from matched m left join profiles p on p.id = m.id
    order by m.created_at desc
    limit least(p_limit, 200) offset greatest(p_offset, 0);
end;
$$;

-- Ban for p_days (null = lift the ban). A ban also ends their sessions.
create or replace function admin_set_user_ban(p_user uuid, p_days int)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_user = auth.uid() then raise exception 'You can’t ban yourself.'; end if;
  update auth.users set banned_until = case when p_days is null then null else now() + make_interval(days => p_days) end where id = p_user;
  if p_days is not null then delete from auth.sessions where user_id = p_user; end if;
  perform audit(case when p_days is null then 'unban_user' else 'ban_user' end, 'users', p_user::text, jsonb_build_object('days', p_days));
end;
$$;

-- Moderation: fix an offensive public name, or hide someone from attendee lists.
create or replace function admin_update_user_profile(p_user uuid, p_display_name text, p_show_attendance boolean)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  update profiles set display_name = nullif(trim(p_display_name), ''), show_attendance = p_show_attendance where id = p_user;
  perform audit('edit_user_profile', 'users', p_user::text, jsonb_build_object('display_name', p_display_name, 'show_attendance', p_show_attendance));
end;
$$;

create or replace function admin_delete_user(p_user uuid)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare e text;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_user = auth.uid() then raise exception 'You can’t delete yourself here.'; end if;
  select lower(email) into e from auth.users where id = p_user;
  if exists (select 1 from admins where email = e) then raise exception 'Remove them as an admin first.'; end if;
  delete from auth.users where id = p_user;
  perform audit('delete_user', 'users', p_user::text, jsonb_build_object('email', e));
end;
$$;

revoke all on function admin_list_admins(), admin_add_admin(text), admin_remove_admin(text), admin_list_users(text, int, int),
  admin_set_user_ban(uuid, int), admin_update_user_profile(uuid, text, boolean), admin_delete_user(uuid) from public, anon;
grant execute on function admin_list_admins(), admin_add_admin(text), admin_remove_admin(text), admin_list_users(text, int, int),
  admin_set_user_ban(uuid, int), admin_update_user_profile(uuid, text, boolean), admin_delete_user(uuid) to authenticated;

-- The other admin functions: no anonymous callers at all.
revoke all on function admin_placement_stats(), apply_event_corrections() from public, anon;
grant execute on function admin_placement_stats() to authenticated;
grant execute on function apply_event_corrections() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Review queue: alerts made from the calendar get a quick look too.
-- ---------------------------------------------------------------------------

alter table alerts add column reviewed_at timestamptz;
update alerts set reviewed_at = now();   -- everything so far counts as seen

-- ---------------------------------------------------------------------------
-- Small fix: push tokens must look like Expo push tokens.
-- ---------------------------------------------------------------------------

create or replace function register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]{10,80}\]$' or p_platform not in ('ios', 'android') then
    raise exception 'invalid push token';
  end if;
  insert into push_tokens (token, platform) values (p_token, p_platform)
  on conflict (token) do update set last_seen_at = now();
end;
$$;
