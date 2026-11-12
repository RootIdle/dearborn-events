-- Likes on Circle posts, Moments and wall posts: a heart and a count, like any social feed. Only people who can see
-- a post can like it (friends of the author, or people with an RSVP for a wall post).

create table post_likes (
  post_id uuid not null references posts on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table post_likes enable row level security;
create policy "own rows" on post_likes for select to authenticated using (user_id = auth.uid());

create function toggle_post_like(p_post uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if get_post(p_post) is null then raise exception 'not found'; end if;
  delete from post_likes where post_id = p_post and user_id = auth.uid();
  if found then return false; end if;
  insert into post_likes (post_id, user_id) values (p_post, auth.uid());
  return true;
end $$;
revoke all on function toggle_post_like(uuid) from public, anon;
grant execute on function toggle_post_like(uuid) to authenticated;

-- Every post now carries its like count and whether I liked it.
create or replace function post_json(p posts) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'scope', p.scope, 'author', person_json(p.author_id), 'is_mine', p.author_id = auth.uid(),
    'body', p.body, 'media_path', p.media_path, 'pinned', p.pinned, 'event_id', p.event_id, 'created_at', p.created_at, 'expires_at', p.expires_at,
    'like_count', (select count(*) from post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from post_likes l where l.post_id = p.id and l.user_id = auth.uid()))
$$;
