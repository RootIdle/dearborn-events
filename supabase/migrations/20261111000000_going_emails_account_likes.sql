-- One "You're going!" email per person per event (supabase/functions/going-email).
create table if not exists going_emails (
  user_id  uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references events (id) on delete cascade,
  sent_at  timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table going_emails enable row level security;

-- Liking needs an account now. Likes guests already made still count; they just can't add or remove any.
create or replace function toggle_like(p_event_id uuid, p_device_id text default null)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  v_liker text := current_liker(p_device_id);
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  delete from event_likes where event_id = p_event_id and liker = v_liker;
  if found then return false; end if;
  insert into event_likes (event_id, liker, user_id) values (p_event_id, v_liker, auth.uid());
  return true;
end;
$$;
revoke all on function toggle_like(uuid, text) from public, anon;
grant execute on function toggle_like(uuid, text) to authenticated;
