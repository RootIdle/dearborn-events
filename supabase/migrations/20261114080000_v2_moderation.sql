-- Moderation in the admin portal (Apple 1.2: reported content handled within a day): open post reports with the
-- post, its author and the event, and one decision per post (remove it, or keep it and close the reports).

/** Posts with open reports, most reported first. Admins only. */
create function admin_post_reports() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_admin() then null else coalesce(jsonb_agg(x order by x ->> 'reports' desc, x ->> 'first_at'), '[]') end
  from (
    select jsonb_build_object(
      'post_id', p.id, 'scope', p.scope, 'body', p.body, 'media_path', p.media_path, 'state', p.moderation_state,
      'created_at', p.created_at, 'author_id', p.author_id, 'author', (select username from profiles where id = p.author_id),
      'event', (select title from events where id = p.event_id),
      'reports', count(r.*), 'reasons', jsonb_agg(distinct r.reason), 'first_at', min(r.created_at)
    ) as x
    from posts p join post_reports r on r.post_id = p.id and r.resolved_at is null
    group by p.id
  ) t
$$;

/** Remove the post (it disappears everywhere) or keep it (visible again, reports closed). Logged. */
create function resolve_post_report(p_post uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_action not in ('remove', 'keep') then raise exception 'unknown action'; end if;
  update posts set moderation_state = case when p_action = 'remove' then 'removed' else 'approved' end where id = p_post;
  update post_reports set resolved_at = now(), resolution = p_action where post_id = p_post and resolved_at is null;
  perform audit('post_' || p_action, 'posts', p_post::text, '{}'::jsonb);
end $$;

revoke all on function admin_post_reports() from public, anon;
revoke all on function resolve_post_report(uuid, text) from public, anon;
grant execute on function admin_post_reports() to authenticated;
grant execute on function resolve_post_report(uuid, text) to authenticated;
