-- Results emails sent to organizers from the admin portal (supabase/functions/promotion-email, through Resend),
-- with their delivery status as Resend reports it: sent → delivered, or bounced / complained / delayed.
create table promotion_emails (
  id            uuid primary key default gen_random_uuid(),
  promotion_id  uuid not null references promotions (id) on delete cascade,
  to_email      text not null check (to_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(to_email) <= 254),
  subject       text not null,
  resend_id     text unique,
  status        text not null default 'sending'
                check (status in ('sending', 'sent', 'delivered', 'delivery_delayed', 'bounced', 'complained', 'failed')),
  error         text,
  sent_by       text,
  created_at    timestamptz not null default now(),
  checked_at    timestamptz
);
create index promotion_emails_promotion_idx on promotion_emails (promotion_id, created_at desc);
alter table promotion_emails enable row level security;
create policy "admin read" on promotion_emails for select to authenticated using (is_admin());
create trigger audit_admin_changes after insert or update or delete on promotion_emails for each row execute function audit_row();
