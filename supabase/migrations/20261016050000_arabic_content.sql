-- Arabic content: translated event text, sponsor copy, and Instagram drafts that carry translations.

alter table events
  add column title_ar           text,
  add column description_ar     text,
  -- md5(title|description) when translated; a mismatch means the English changed and needs re-translating.
  add column translation_source text;

alter table businesses          add column tagline_ar  text;
alter table featured_placements add column headline_ar text;

create or replace view current_featured with (security_invoker = true) as
select
  p.id as placement_id,
  p.slot,
  p.starts_on,
  p.ends_on,
  coalesce(p.headline, b.tagline) as headline,
  p.cta_label,
  coalesce(p.cta_url, b.website) as cta_url,
  b.id as business_id,
  b.name,
  b.description,
  b.logo_url,
  b.image_url,
  b.website,
  b.phone,
  b.address,
  b.category,
  coalesce(p.headline_ar, b.tagline_ar) as headline_ar
from featured_placements p
join businesses b on b.id = p.business_id
where p.status = 'active'
  and (now() at time zone 'America/Detroit')::date between p.starts_on and p.ends_on;

-- Instagram drafts: copy Claude's Arabic title/description when publishing.
create or replace function publish_event_candidate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  x jsonb := new.extracted;
  v_source smallint;
  v_category smallint;
  v_event uuid;
  v_starts timestamptz;
begin
  if new.status <> 'approved' or old.status = 'approved' or new.event_id is not null then
    return new;
  end if;
  if x is null or x ->> 'starts_at' is null then
    raise exception 'Candidate % has no extracted start time; edit extracted.starts_at first', new.id;
  end if;

  v_starts := (x ->> 'starts_at')::timestamptz;
  select id into v_source from sources where slug = 'instagram';
  select id into v_category from categories where slug = coalesce(x ->> 'category', 'community');

  insert into events (
    source_id, external_uid, title, description, starts_at, ends_at, all_day,
    location_text, category_id, image_url, url, organizer_name, price_text, is_free,
    source_post_url, dedupe_hash, title_ar, description_ar, translation_source
  ) values (
    v_source, new.media_id, x ->> 'title', x ->> 'description', v_starts,
    nullif(x ->> 'ends_at', '')::timestamptz, coalesce((x ->> 'all_day')::boolean, false),
    x ->> 'location', v_category, new.image_url, new.permalink, x ->> 'organizer',
    x ->> 'price_text', (x ->> 'is_free')::boolean, new.permalink,
    coalesce(x ->> 'dedupe_hash', md5(new.media_id)),
    x ->> 'title_ar', x ->> 'description_ar',
    case when x ? 'title_ar' then md5(coalesce(x ->> 'title', '') || '|' || coalesce(x ->> 'description', '')) end
  )
  on conflict (source_id, external_uid) do update set
    title = excluded.title, description = excluded.description, starts_at = excluded.starts_at,
    ends_at = excluded.ends_at, location_text = excluded.location_text, image_url = excluded.image_url,
    title_ar = excluded.title_ar, description_ar = excluded.description_ar, translation_source = excluded.translation_source
  returning id into v_event;

  new.event_id := v_event;
  new.reviewed_at := now();
  return new;
end;
$$;

