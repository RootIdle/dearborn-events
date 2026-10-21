-- Local development data only (never pushed to the hosted project). Reference data lives in migrations.

-- Sample sponsor so the featured card renders in local dev.
with b as (
  insert into businesses (name, tagline, description, website, phone, address, category)
  values ('Sample Café', 'Fresh pastries & Arabic coffee', 'Placeholder sponsor for local development.',
          'https://example.com', '313-555-0100', '13000 Michigan Ave, Dearborn, MI', 'restaurant')
  returning id
)
insert into featured_placements (business_id, slot, starts_on, ends_on, status, cta_label)
select id, 'week',
       (now() at time zone 'America/Detroit')::date,
       (now() at time zone 'America/Detroit')::date + 6,
       'active', 'Visit website'
from b;
