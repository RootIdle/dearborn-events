-- "N interested" as a computed column: select=id,title,interested and order=interested.desc both work.
create function interested(e events)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from saved_events s where s.event_id = e.id;
$$;

grant execute on function interested(events) to anon, authenticated;

-- App Store rule 5.1.1(v): users who can create an account must be able to delete it in the app.
create function delete_my_account()
returns void
language sql
security definer
set search_path = public, auth
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
