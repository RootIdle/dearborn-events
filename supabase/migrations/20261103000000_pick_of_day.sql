-- Pick of the day is chosen by an admin (the portal's event editor), never automatically. One event holds the
-- slot at a time: picking another takes its place. Imports never write picked_at, so the pick survives them.
alter table events add column picked_at timestamptz;
create unique index events_one_pick on events ((true)) where picked_at is not null;

create or replace function set_pick(p_event uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  -- Clear the slot first (the unique index allows one pick), then give it to this event.
  update events set picked_at = null where picked_at is not null and (p_on or id = p_event);
  if p_on then
    update events set picked_at = now() where id = p_event;
  end if;
end;
$$;
revoke all on function set_pick(uuid, boolean) from public, anon;
grant execute on function set_pick(uuid, boolean) to authenticated;
