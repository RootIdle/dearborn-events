-- New promotion prices (2026-11-06): Boost $49 / $98, Featured $89 / $178. Requests already sent keep their price.
update promotion_packages set price_cents = case code
  when 'boost-7' then 4900
  when 'boost-14' then 9800
  when 'featured-7' then 8900
  when 'featured-14' then 17800
end
where code in ('boost-7', 'boost-14', 'featured-7', 'featured-14');
