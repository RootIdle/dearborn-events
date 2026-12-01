-- Social pushes, sent right away (2026-12-01). Friend requests and accepts, circle invite links, plan invites,
-- plans locking and friends going all land in `activity`, but nothing ever pushed them: the batch sender
-- (ingest/src/notify.ts) runs three times a day and never read that table. Now any new unsent activity row pings
-- the activity-push function, which sends what's waiting (it is idempotent: each row is decided once).
-- Also new: the plan's maker hears when someone they invited says they're in.

create extension if not exists pg_net with schema extensions;

-- Where the database pings. One row; the function itself needs no secret (it only sends what's already queued).
create table push_hook (
  id int primary key default 1 check (id = 1),
  url text not null
);
alter table push_hook enable row level security;
insert into push_hook (url) values ('https://xdtkddevsmymghlegmzx.supabase.co/functions/v1/activity-push');

-- Never lets a failed ping break what the person was doing (sending an invite, saying they're in ...).
create function ping_activity_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_url text;
begin
  if not exists (select 1 from new_rows where push_decided_at is null) then return null; end if;
  select url into v_url from push_hook where id = 1;
  if v_url is null then return null; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 10000);
  return null;
exception when others then
  raise warning 'activity push ping failed: %', sqlerrm;
  return null;
end $$;
revoke all on function ping_activity_push() from public, anon, authenticated;

create trigger activity_push_insert after insert on activity
  referencing new table as new_rows for each statement execute function ping_activity_push();
-- A bundled row (friends going) grows and is queued again.
create trigger activity_push_update after update on activity
  referencing new table as new_rows for each statement execute function ping_activity_push();

-- Someone invited to a plan says they're in (or running late): its maker hears about it, once per person per plan.
create function notify_plan_joined(p_plan uuid, p_user uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare pl crew_plans;
begin
  select * into pl from crew_plans where id = p_plan;
  if pl.id is null or pl.owner_id = p_user or blocked_between(pl.owner_id, p_user) then return; end if;
  perform add_activity(pl.owner_id, 'plan_joined', 'social',
    jsonb_build_object('person', person_json(p_user), 'reply', coalesce(p_reply, 'in'), 'plan', jsonb_build_object('id', p_plan, 'title', pl.title)),
    '/plans/' || p_plan, 'plan_joined:' || p_plan || ':' || p_user);
end $$;
revoke all on function notify_plan_joined(uuid, uuid, text) from public, anon, authenticated;

create or replace function set_plan_reply(p_plan uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare was text;
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if p_reply is not null and p_reply not in ('in', 'late', 'out') then raise exception 'unknown reply'; end if;
  select reply into was from plan_members where plan_id = p_plan and user_id = auth.uid();
  update plan_members set reply = p_reply, replied_at = now(),
         joined_at = case when p_reply in ('in', 'late') then coalesce(joined_at, now()) else joined_at end
  where plan_id = p_plan and user_id = auth.uid();
  if p_reply in ('in', 'late') and coalesce(was, '') not in ('in', 'late') then
    perform notify_plan_joined(p_plan, auth.uid(), p_reply);
  end if;
end $$;

create or replace function join_plan(p_plan uuid, p_join boolean) returns void
language plpgsql security definer set search_path = public as $$
declare was timestamptz;
begin
  if not is_plan_member(p_plan) then raise exception 'not allowed'; end if;
  if p_join then
    select joined_at into was from plan_members where plan_id = p_plan and user_id = auth.uid();
    update plan_members set joined_at = coalesce(joined_at, now()) where plan_id = p_plan and user_id = auth.uid();
    if was is null then perform notify_plan_joined(p_plan, auth.uid(), 'in'); end if;
  else
    if exists (select 1 from crew_plans where id = p_plan and owner_id = auth.uid()) then
      delete from crew_plans where id = p_plan;
    else
      delete from plan_members where plan_id = p_plan and user_id = auth.uid();
      delete from plan_votes where plan_id = p_plan and user_id = auth.uid();
      delete from ride_seats where rider_id = auth.uid() and ride_id in (select id from ride_offers where plan_id = p_plan);
      delete from ride_offers where plan_id = p_plan and driver_id = auth.uid();
    end if;
  end if;
end $$;
