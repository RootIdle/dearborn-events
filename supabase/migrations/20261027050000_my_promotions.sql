-- The organizer portal (exploredearborn.com/promote/my): after signing in with an emailed code, an organizer
-- sees every promotion booked under that email, with its status and a link to its results report.
-- Matched on the account's verified email, so nobody sees another organizer's promotions.
create or replace function my_promotions()
returns table (
  id uuid, created_at timestamptz, kind text, status text, payment_status text, price_cents integer,
  starts_on date, ends_on date, report_token uuid, event_title text, event_starts_at timestamptz, event_image text
)
language sql stable security definer set search_path = public as $$
  select p.id, p.created_at, p.kind, p.status, p.payment_status, p.price_cents, p.starts_on, p.ends_on, p.report_token,
         coalesce(e.title, s.title), e.starts_at, e.image_url
  from promotions p
  left join events e on e.id = p.event_id
  left join event_submissions s on s.id = p.submission_id
  where auth.uid() is not null
    and lower(p.contact_email) = lower(auth.jwt() ->> 'email')
    and p.status <> 'awaiting_payment'
  order by coalesce(p.starts_on, p.created_at::date) desc;
$$;
revoke all on function my_promotions() from public, anon;
grant execute on function my_promotions() to authenticated;
