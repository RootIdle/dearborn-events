-- Likes: a quick heart on any event, separate from saving it or RSVPing.
-- Guests can like too: their likes are keyed to the app's anonymous per-install id.

create table event_likes (
  event_id   uuid not null references events (id) on delete cascade,
  -- 'u:<user id>' for signed-in people, 'd:<device id>' for guests
  liker      text not null,
  user_id    uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, liker)
);

create index event_likes_liker_idx on event_likes (liker);

-- No direct access: likes go through the functions below, which work out who is liking.
alter table event_likes enable row level security;

create or replace function current_liker(p_device_id text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null then return 'u:' || auth.uid(); end if;
  if p_device_id is null or length(p_device_id) not between 8 and 64 or p_device_id !~ '^[a-z0-9-]+$' then
    raise exception 'invalid device id';
  end if;
  return 'd:' || p_device_id;
end;
$$;

-- Returns true when the event is now liked, false when the like was removed.
create or replace function toggle_like(p_event_id uuid, p_device_id text default null)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  v_liker text := current_liker(p_device_id);
begin
  delete from event_likes where event_id = p_event_id and liker = v_liker;
  if found then return false; end if;
  insert into event_likes (event_id, liker, user_id) values (p_event_id, v_liker, auth.uid());
  return true;
end;
$$;

create or replace function my_likes(p_device_id text default null)
returns setof uuid language sql stable security definer set search_path = public as $$
  select event_id from event_likes where liker = current_liker(p_device_id);
$$;

-- Like count as a computed column: select=likes on events.
create or replace function likes(e events)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from event_likes l where l.event_id = e.id;
$$;

grant execute on function toggle_like(uuid, text), my_likes(text), likes(events) to anon, authenticated;
revoke execute on function current_liker(text) from public, anon, authenticated;

-- Trending now counts likes too (a like is lighter than a save).
create or replace function trending_score(e events)
returns numeric language sql stable security definer set search_path = public as $$
  select
      coalesce((select sum(case when s.status = 'going' then 3 else 2 end) from saved_events s where s.event_id = e.id), 0)
    + coalesce((select count(*) from saved_events s where s.event_id = e.id and s.updated_at > now() - interval '7 days'), 0) * 2
    + coalesce((select count(*) from event_likes l where l.event_id = e.id), 0) * 1.5
    + coalesce((select count(*) from event_likes l where l.event_id = e.id and l.created_at > now() - interval '3 days'), 0)
    + coalesce((select case c.slug when 'festivals' then 4 when 'entertainment' then 3.5 when 'family' then 3
                                   when 'arts-culture' then 2.5 when 'sports-rec' then 1.5 when 'library' then 1 else 0 end
                from categories c where c.id = e.category_id), 0)
    + case when e.image_url is not null then 2 else 0 end
    + case when e.fun_fact is not null then 0.5 else 0 end;
$$;
