-- Sign-up asks people to check "I agree to the Terms of Use and Privacy Policy". Keep a record of when each
-- account agreed and to which version (the Terms' effective date), so a later version can ask again.
alter table profiles
  add column terms_version     text,
  add column terms_accepted_at timestamptz;

-- The time comes from the server, never the device.
create or replace function accept_terms(p_version text)
returns void
language sql
security definer
set search_path = public
as $$
  update profiles set terms_version = left(p_version, 20), terms_accepted_at = now() where id = auth.uid();
$$;

revoke all on function accept_terms(text) from public, anon;
grant execute on function accept_terms(text) to authenticated;
