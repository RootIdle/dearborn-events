-- Opening a post from a link (/posts/{id}) and logging a tapped push (push_opened).

/** One post, if I may see it: my own; a friend's Circle post or live Moment; a wall post on an event I RSVP'd to. */
create function get_post(p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select post_json(p) from posts p
  where p.id = p_post and p.moderation_state in ('visible', 'approved')
    and not blocked_between(auth.uid(), p.author_id)
    and (p.expires_at is null or p.expires_at > now())
    and (
      p.author_id = auth.uid()
      or (p.scope in ('circle', 'moment') and are_friends(auth.uid(), p.author_id))
      or (p.scope = 'event_wall' and can_see_wall(p.event_id))
    )
$$;
revoke all on function get_post(uuid) from public, anon;
grant execute on function get_post(uuid) to authenticated;

/** A push was tapped: counts toward notification health (opens per type). */
create function push_opened(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update activity set opened_at = coalesce(opened_at, now()), read_at = coalesce(read_at, now()) where id = p_id and user_id = auth.uid()
$$;
revoke all on function push_opened(uuid) from public, anon;
grant execute on function push_opened(uuid) to authenticated;
