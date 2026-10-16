-- The app labels events by source ("via Instagram"); expose only name/slug publicly.
create policy "public read" on sources for select using (true);
revoke select on sources from anon, authenticated;
grant select (id, slug, name, kind) on sources to anon, authenticated;
