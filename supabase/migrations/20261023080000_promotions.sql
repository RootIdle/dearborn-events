-- Paid promotions for events (never plain business ads; a grand opening is an event):
--   featured  the Featured card on Discover (up to 3 events share it, rotating) plus everything in boost
--   boost     first in Happening soon and near the top of the Discover feed, until the event
-- Organizers pay through Stripe Checkout (supabase/functions/promotion-checkout). The card is only authorized;
-- it's charged when an admin approves the promotion and released if it's rejected (promotion-review).
-- Replaces the business placements of the first build (featured_placements / businesses), which stay for history.

-- ---------------------------------------------------------------------------
-- Packages: prices live here so they can change without an app or site release.
-- ---------------------------------------------------------------------------

create table promotion_packages (
  code         text primary key,
  kind         text not null check (kind in ('featured', 'boost')),
  label        text not null,
  label_ar     text,
  days         smallint not null check (days between 1 and 60),
  price_cents  integer not null check (price_cents >= 0),
  active       boolean not null default true,
  sort_order   smallint not null default 0
);

insert into promotion_packages (code, kind, label, label_ar, days, price_cents, sort_order) values
  ('boost-7',      'boost',    'Boost · 7 days',     'تعزيز · 7 أيام',     7,  2500, 1),
  ('boost-14',     'boost',    'Boost · 14 days',    'تعزيز · 14 يومًا',   14, 3900, 2),
  ('featured-7',   'featured', 'Featured · 1 week',  'مميّز · أسبوع',      7,  7900, 3),
  ('featured-14',  'featured', 'Featured · 2 weeks', 'مميّز · أسبوعان',    14, 13900, 4);

alter table promotion_packages enable row level security;
create policy "public read active" on promotion_packages for select using (active);
create policy "admin all" on promotion_packages for all to authenticated using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- Promotions (orders)
-- ---------------------------------------------------------------------------

create table promotions (
  id                     uuid primary key default gen_random_uuid(),
  created_at             timestamptz not null default now(),
  kind                   text not null check (kind in ('featured', 'boost')),
  package                text references promotion_packages (code),
  price_cents            integer not null default 0 check (price_cents >= 0),
  --   awaiting_payment → pending (paid, card authorized) → approved / rejected; cancelled (checkout abandoned);
  --   expired (the card authorization lapsed before review)
  status                 text not null default 'awaiting_payment'
                         check (status in ('awaiting_payment', 'pending', 'approved', 'rejected', 'cancelled', 'expired')),
  payment_status         text not null default 'unpaid'
                         check (payment_status in ('unpaid', 'authorized', 'captured', 'released', 'refunded', 'failed', 'comped')),
  event_id               uuid references events (id) on delete set null,
  submission_id          uuid references event_submissions (id) on delete set null,
  starts_on              date,
  ends_on                date,
  contact_name           text not null check (length(contact_name) between 2 and 80),
  contact_email          text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(contact_email) <= 254),
  organization           text check (length(organization) <= 140),
  stripe_session_id      text unique,
  stripe_payment_intent  text unique,
  -- Private link for the organizer's results page (exploredearborn.com/report/?t=…).
  report_token           uuid not null unique default gen_random_uuid(),
  review_note            text,
  reviewed_at            timestamptz,
  check (event_id is not null or submission_id is not null),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create index promotions_live_idx on promotions (starts_on, ends_on) where status = 'approved';
create index promotions_event_idx on promotions (event_id);

alter table promotions enable row level security;
-- No public access at all: checkout and the webhook use the service role; the app reads live_promotions().
create policy "admin all" on promotions for all to authenticated using (is_admin()) with check (is_admin());

create trigger audit_admin_changes after insert or update or delete on promotions for each row execute function audit_row();
create trigger audit_admin_changes after insert or update or delete on promotion_packages for each row execute function audit_row();

-- A submission's promotion follows it to the event it becomes.
create or replace function link_submission_promotions()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.event_id is not null and new.event_id is distinct from old.event_id then
    update promotions set event_id = new.event_id where submission_id = new.id and event_id is null;
  end if;
  return new;
end;
$$;
create trigger link_promotions after update of event_id on event_submissions for each row execute function link_submission_promotions();

-- ---------------------------------------------------------------------------
-- What the app shows today
-- ---------------------------------------------------------------------------

create or replace function live_promotions()
returns table (promotion_id uuid, kind text, event_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.kind, p.event_id
  from promotions p
  join events e on e.id = p.event_id
  where p.status = 'approved'
    and p.payment_status in ('captured', 'comped')
    and (now() at time zone 'America/Detroit')::date between p.starts_on and p.ends_on
    and e.status = 'scheduled' and not e.hidden and e.duplicate_of is null and not e.sold_out
    and coalesce(e.ends_at, e.starts_at) > now()
  order by p.starts_on, p.created_at;
$$;
revoke all on function live_promotions() from public;
grant execute on function live_promotions() to anon, authenticated;

-- How many promotions of a kind overlap a date range (pending ones hold their spot).
create or replace function promotion_load(p_kind text, p_from date, p_to date, p_except uuid default null)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from promotions
  where kind = p_kind
    and status in ('pending', 'approved')
    and starts_on <= p_to and ends_on >= p_from
    and id is distinct from p_except;
$$;
revoke all on function promotion_load(text, date, date, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Views and taps, for the organizer's report
-- ---------------------------------------------------------------------------

-- One row per person per day per kind: "views" are unique daily views, so nothing is inflated by scrolling.
create table promotion_events (
  promotion_id  uuid not null references promotions (id) on delete cascade,
  kind          text not null check (kind in ('impression', 'tap', 'ticket')),
  device_id     text not null,
  day           date not null default (now() at time zone 'America/Detroit')::date,
  created_at    timestamptz not null default now(),
  primary key (promotion_id, kind, device_id, day)
);
alter table promotion_events enable row level security;
create policy "admin read" on promotion_events for select to authenticated using (is_admin());

create or replace function log_promotion(p_promotion uuid, p_kind text, p_device_id text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if p_device_id is null or length(p_device_id) not between 8 and 64 or p_device_id !~ '^[a-z0-9-]+$' then
    raise exception 'invalid device id';
  end if;
  if p_kind not in ('impression', 'tap', 'ticket') then raise exception 'invalid kind'; end if;
  -- Only promotions that are actually live can be counted.
  if not exists (select 1 from live_promotions() l where l.promotion_id = p_promotion) then return; end if;
  insert into promotion_events (promotion_id, kind, device_id) values (p_promotion, p_kind, p_device_id) on conflict do nothing;
end;
$$;
revoke all on function log_promotion(uuid, text, text) from public;
grant execute on function log_promotion(uuid, text, text) to anon, authenticated;

-- Totals and a day-by-day series for one promotion.
create or replace function promotion_report_for(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with p as (select * from promotions where id = p_id),
  ev as (select e.* from events e join p on p.event_id = e.id),
  days as (
    select d::date as day from p, generate_series(p.starts_on, least(p.ends_on, (now() at time zone 'America/Detroit')::date), interval '1 day') d
  ),
  daily as (
    select days.day,
      count(*) filter (where pe.kind = 'impression') as views,
      count(*) filter (where pe.kind = 'tap') as taps,
      count(*) filter (where pe.kind = 'ticket') as tickets
    from days left join promotion_events pe on pe.promotion_id = p_id and pe.day = days.day
    group by days.day order by days.day
  )
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'package', p.package, 'status', p.status,
    'starts_on', p.starts_on, 'ends_on', p.ends_on, 'organization', p.organization,
    'event', (select jsonb_build_object('id', ev.id, 'title', ev.title, 'starts_at', ev.starts_at, 'location', ev.location_text, 'image_url', ev.image_url) from ev),
    'totals', jsonb_build_object(
      'views', (select count(*) from promotion_events where promotion_id = p_id and kind = 'impression'),
      'people', (select count(distinct device_id) from promotion_events where promotion_id = p_id and kind = 'impression'),
      'taps', (select count(*) from promotion_events where promotion_id = p_id and kind = 'tap'),
      'tickets', (select count(*) from promotion_events where promotion_id = p_id and kind = 'ticket'),
      'saves', (select count(*) from saved_events s where s.event_id = p.event_id and s.updated_at::date between p.starts_on and p.ends_on),
      'going', (select count(*) from saved_events s where s.event_id = p.event_id and s.status = 'going'),
      'likes', (select count(*) from event_likes l where l.event_id = p.event_id and l.created_at::date between p.starts_on and p.ends_on)
    ),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'views', views, 'taps', taps, 'tickets', tickets)), '[]') from daily)
  ) from p;
$$;
revoke all on function promotion_report_for(uuid) from public, anon, authenticated;

-- The organizer's private results link.
create or replace function promotion_report(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select promotion_report_for(id) from promotions where report_token = p_token and status = 'approved';
$$;
revoke all on function promotion_report(uuid) from public;
grant execute on function promotion_report(uuid) to anon, authenticated;

create or replace function admin_promotion_report(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return promotion_report_for(p_id);
end;
$$;
revoke all on function admin_promotion_report(uuid) from public, anon;
grant execute on function admin_promotion_report(uuid) to authenticated;

-- Every promotion that ran in a month, with its results: the monthly summary.
create or replace function admin_promotion_summary(p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'from', v_from, 'to', v_to,
    'revenue_cents', (select coalesce(sum(price_cents), 0) from promotions where payment_status = 'captured' and reviewed_at::date between v_from and v_to),
    'promotions', (
      select coalesce(jsonb_agg(promotion_report_for(id) || jsonb_build_object('price_cents', price_cents, 'contact_email', contact_email, 'payment_status', payment_status) order by starts_on), '[]')
      from promotions where status = 'approved' and starts_on <= v_to and ends_on >= v_from
    )
  );
end;
$$;
revoke all on function admin_promotion_summary(date) from public, anon;
grant execute on function admin_promotion_summary(date) to authenticated;

-- The payment functions (supabase/functions) run as the service role.
grant execute on function promotion_load(text, date, date, uuid) to service_role;
grant execute on function promotion_report_for(uuid) to service_role;
