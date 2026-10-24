-- When tickets go on sale, from the venue's own page or the event's description (ingest/src/lib/on-sale.ts):
-- the member presale, the public on-sale and the online queue opening. Account holders get a heads-up the day
-- before and a "they're on sale" when sales open (ingest/src/notify.ts, kind 'on_sale').
alter table events add column if not exists presale_at timestamptz;
alter table events add column if not exists on_sale_at timestamptz;
alter table events add column if not exists sale_queue_at timestamptz;
-- false when the source gives a date but no time ("Public tickets on sale November 4").
alter table events add column if not exists sale_time_known boolean not null default false;

alter table notification_log drop constraint notification_log_kind_check;
alter table notification_log add constraint notification_log_kind_check check (kind in ('new_events', 'update', 'reminder', 'announcement', 'on_sale'));
