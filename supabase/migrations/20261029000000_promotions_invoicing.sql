-- Promotions are invoiced, not paid by card (Walid, 2026-10-29): the team sends a Zoho Books invoice by hand.
--   request → pending (unpaid) → approved + invoiced → paid (live on its dates) / comped (live, no charge)
--   rejected, or cancelled (taken down; any refund happens in Zoho)
-- Card-era rows ('awaiting_payment', 'authorized', 'captured'…) stay valid so history still reads.
alter table promotions alter column status set default 'pending';

alter table promotions drop constraint promotions_payment_status_check;
alter table promotions add constraint promotions_payment_status_check
  check (payment_status in ('unpaid', 'invoiced', 'paid', 'authorized', 'captured', 'released', 'refunded', 'failed', 'comped'));

-- The Zoho invoice it was billed on, and when it was invoiced and paid.
alter table promotions
  add column invoice_number text check (length(invoice_number) <= 60),
  add column invoiced_at    timestamptz,
  add column paid_at        timestamptz;

-- Live only once paid (or comped): approval alone never puts an unpaid promotion in the app.
create or replace function live_promotions()
returns table (promotion_id uuid, kind text, event_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.kind, p.event_id
  from promotions p
  join events e on e.id = p.event_id
  where p.status = 'approved'
    and p.payment_status in ('paid', 'captured', 'comped')
    and (now() at time zone 'America/Detroit')::date between p.starts_on and p.ends_on
    and e.status = 'scheduled' and not e.hidden and e.duplicate_of is null and not e.sold_out
    and coalesce(e.ends_at, e.starts_at) > now()
  order by p.starts_on, p.created_at;
$$;

-- Monthly summary: revenue is what was paid that month (card-era charges counted by review date).
create or replace function admin_promotion_summary(p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'from', v_from, 'to', v_to,
    'revenue_cents', (
      select coalesce(sum(price_cents), 0) from promotions
      where (payment_status = 'paid' and paid_at::date between v_from and v_to)
         or (payment_status = 'captured' and reviewed_at::date between v_from and v_to)
    ),
    'promotions', (
      select coalesce(jsonb_agg(promotion_report_for(id) || jsonb_build_object('price_cents', price_cents, 'contact_email', contact_email, 'payment_status', payment_status, 'invoice_number', invoice_number) order by starts_on), '[]')
      from promotions where status = 'approved' and starts_on <= v_to and ends_on >= v_from
    )
  );
end;
$$;
revoke all on function admin_promotion_summary(date) from public, anon;
grant execute on function admin_promotion_summary(date) to authenticated;
