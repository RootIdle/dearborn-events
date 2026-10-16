-- Social layer, phase 1: Going / Interested RSVPs and "who's going".

-- ---------------------------------------------------------------------------
-- RSVP status on saves
-- ---------------------------------------------------------------------------

alter table saved_events
  add column status text not null default 'interested' check (status in ('interested', 'going')),
  add column updated_at timestamptz not null default now();

create policy "own saves update" on saved_events
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop view if exists event_interest;

create or replace function interested(e events)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from saved_events s where s.event_id = e.id and s.status = 'interested';
$$;

create function going(e events)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from saved_events s where s.event_id = e.id and s.status = 'going';
$$;

-- Ranking for "Popular": a Going counts more than an Interested.
create function popularity(e events)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when s.status = 'going' then 2 else 1 end), 0)::int
  from saved_events s where s.event_id = e.id;
$$;

grant execute on function going(events), popularity(events) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profiles: real names only, and an opt-out from attendee lists
-- ---------------------------------------------------------------------------

alter table profiles add column show_attendance boolean not null default true;

-- Never derive a public name from the email address.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, avatar_url)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')), ''),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

-- Clear names that were copied from email addresses before this migration.
update profiles p set display_name = null
from auth.users u
where u.id = p.id and p.display_name = split_part(u.email, '@', 1);

-- ---------------------------------------------------------------------------
-- Who's going (public, privacy-preserving)
-- ---------------------------------------------------------------------------

-- "Sarah K." style names for people marked Going who haven't opted out. The caller always sees themselves.
create or replace function event_attendees(p_event_id uuid, p_limit int default 50)
returns table (name text, avatar_url text, is_me boolean)
language sql stable security definer set search_path = public as $$
  select
    case
      when position(' ' in trim(p.display_name)) > 0
        then split_part(trim(p.display_name), ' ', 1) || ' ' ||
             upper(left(regexp_replace(trim(p.display_name), '^.*\s', ''), 1)) || '.'
      else trim(p.display_name)
    end as name,
    p.avatar_url,
    coalesce(s.user_id = auth.uid(), false) as is_me
  from saved_events s
  join profiles p on p.id = s.user_id
  where s.event_id = p_event_id
    and s.status = 'going'
    and p.display_name is not null
    and (p.show_attendance or s.user_id = auth.uid())
  order by (s.user_id = auth.uid()) desc, s.updated_at desc
  limit least(p_limit, 100);
$$;

grant execute on function event_attendees(uuid, int) to anon, authenticated;
