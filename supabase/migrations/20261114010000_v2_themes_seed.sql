-- Seasons, holiday themes and the 2026-27 holiday calendar (docs/v2-spec/data/seed, design/tokens.json).
-- Banner copy from design/reference/Main.dc.html and HolidayBanner.dc.html. Edit later in the portal.

insert into seasons (key, name, name_ar, start_md, end_md, accent, accent_text_light, accent_text_dark, stamp_code, banner) values
  ('spring', 'Spring', 'الربيع', '03-20', '06-20', '#7BD389', '#2E7D43', '#7BD389', 'spring-bloom', '{"en":{"eyebrow":"SPRING SEASON","title":"Spring picks around Dearborn","headline":"Spring''s out.\nSo are you."},"ar":{"eyebrow":"موسم الربيع","title":"اختيارات الربيع في ديربورن","headline":"الربيع هنا.\nوأنت أيضاً."}}'::jsonb),
  ('summer', 'Summer', 'الصيف', '06-21', '09-22', '#FFC145', '#8A5300', '#FFC145', 'summer-nights', '{"en":{"eyebrow":"SUMMER SEASON","title":"Downtown Dearborn Summer Series","headline":"Long nights.\nLoud summer."},"ar":{"eyebrow":"موسم الصيف","title":"سلسلة صيف وسط ديربورن","headline":"ليالٍ طويلة.\nوصيف صاخب."}}'::jsonb),
  ('fall', 'Fall', 'الخريف', '09-23', '12-20', '#FF8A3D', '#B4480E', '#FF8A3D', 'harvest-moon', '{"en":{"eyebrow":"FALL SEASON","title":"Fall picks before the first snow","headline":"Last of fall,\nfirst of the lights."},"ar":{"eyebrow":"موسم الخريف","title":"اختيارات الخريف قبل أول ثلج","headline":"آخر الخريف،\nوأول الأضواء."}}'::jsonb),
  ('winter', 'Winter', 'الشتاء', '12-21', '03-19', '#8CC8FF', '#1F5FA8', '#8CC8FF', 'first-snow', '{"en":{"eyebrow":"WINTER SEASON","title":"MI Bright Lights runs nightly","headline":"Cold out.\nWarm in here."},"ar":{"eyebrow":"موسم الشتاء","title":"MI Bright Lights كل ليلة","headline":"بارد في الخارج.\nدافئ هنا."}}'::jsonb);

insert into holiday_themes (key, accent, accent_text_light, accent_text_dark, banner) values
  ('halloween', '#FF8A3D', '#B4480E', '#FF8A3D', '{"en":{"eyebrow":"HALLOWEEN","title":"Dearborn Haunted Trail at Ford Field Park","headline":"Tricks, treats\n& haunted trails."},"ar":{"eyebrow":"هالوين","title":"ممر ديربورن المسكون\nفي حديقة فورد فيلد","headline":"حلوى ومفاجآت\nوممرات مسكونة."}}'::jsonb),
  ('thanksgiving', '#F2B279', '#8A3508', '#F2B279', '{"en":{"eyebrow":"THANKSGIVING","title":"Shop Small in Downtown Dearborn","headline":"Grateful for\nDearborn."},"ar":{"eyebrow":"عيد الشكر","title":"تسوّق محلياً\nفي وسط ديربورن","headline":"ممتنّون\nلديربورن."}}'::jsonb),
  ('christmas', '#4FBF7F', '#1E6B43', '#4FBF7F', '{"en":{"eyebrow":"WINTER HOLIDAYS","title":"MI Bright Lights and Santa Under the Stars","headline":"Merry, bright\n& local."},"ar":{"eyebrow":"أعياد الشتاء","title":"MI Bright Lights\nوسانتا تحت النجوم","headline":"أعياد مضيئة\nوقريبة منك."}}'::jsonb),
  ('nye', '#B8A4FF', '#5B3FC4', '#B8A4FF', '{"en":{"eyebrow":"NEW YEAR''S EVE","title":"Noon Year''s Eve at the Library","headline":"Last days\nof the year."},"ar":{"eyebrow":"رأس السنة","title":"احتفال منتصف النهار\nفي المكتبة","headline":"الأيام الأخيرة\nمن العام."}}'::jsonb),
  ('ramadan', '#FFC145', '#8A5300', '#FFC145', '{"en":{"eyebrow":"RAMADAN","title":"Ramadan Nights in West Downtown","headline":"Long nights,\nfull tables."},"ar":{"eyebrow":"رمضان","title":"ليالي رمضان\nفي وسط المدينة الغربي","headline":"ليالٍ طويلة\nوموائد عامرة."}}'::jsonb),
  ('eid', '#2EC4B6', '#137A70', '#2EC4B6', '{"en":{"eyebrow":"EID","title":"Community Eid Breakfast","headline":"Eid Mubarak,\nDearborn."},"ar":{"eyebrow":"العيد","title":"فطور العيد\nالمجتمعي","headline":"عيد مبارك\nيا ديربورن."}}'::jsonb),
  ('july4', '#4D7CFE', '#2A55C9', '#8AA8FF', '{"en":{"eyebrow":"JULY 4TH","title":"Under the Stars at PEACE Park West","headline":"Summer nights\nunder the stars."},"ar":{"eyebrow":"الرابع من يوليو","title":"Under the Stars\nفي بيس بارك الغربي","headline":"ليالي الصيف\nتحت النجوم."}}'::jsonb),
  ('heritage', '#7BD389', '#2E7D43', '#7BD389', '{"en":{"eyebrow":"HERITAGE MONTH","title":"Heritage Month at the Arab American National Museum","headline":"Our story,\nour city."},"ar":{"eyebrow":"شهر التراث","title":"شهر التراث في المتحف\nالعربي الأمريكي الوطني","headline":"قصتنا،\nمدينتنا."}}'::jsonb);

insert into holiday_overlays (key, name, name_ar, start_date, end_date, theme_key, enabled, estimated, collection_only, sort_order, stamp_code) values
  ('thanksgiving-2026', 'Thanksgiving', 'عيد الشكر', '2026-11-20', '2026-11-27', 'thanksgiving', true, false, false, 0, 'gratitude'),
  ('small-business-saturday-2026', 'Small Business Saturday', 'سبت الأعمال الصغيرة', '2026-11-28', '2026-11-28', null, true, false, true, 1, null),
  ('christmas-2026', 'Christmas and winter holidays', 'أعياد الشتاء', '2026-12-01', '2026-12-26', 'christmas', true, false, false, 2, 'bright-holidays'),
  ('nye-2026', 'New Year''s Eve', 'رأس السنة', '2026-12-30', '2027-01-01', 'nye', true, false, false, 3, 'fireworks'),
  ('ramadan-2027', 'Ramadan Nights', 'ليالي رمضان', '2027-02-08', '2027-03-09', 'ramadan', true, true, false, 4, 'ramadan-nights'),
  ('eid-al-fitr-2027', 'Eid al-Fitr', 'عيد الفطر', '2027-03-10', '2027-03-12', 'eid', true, true, false, 5, 'eid-mubarak'),
  ('heritage-2027', 'Arab American Heritage Month', 'شهر التراث العربي الأمريكي', '2027-04-01', '2027-04-30', 'heritage', true, false, false, 6, 'heritage'),
  ('eid-al-adha-2027', 'Eid al-Adha', 'عيد الأضحى', '2027-05-16', '2027-05-19', 'eid', true, true, false, 7, 'eid-mubarak'),
  ('july4-2027', 'July 4th', 'الرابع من يوليو', '2027-07-01', '2027-07-04', 'july4', true, false, false, 8, 'fireworks'),
  ('halloween-2027', 'Halloween', 'الهالوين', '2027-10-01', '2027-10-31', 'halloween', true, false, false, 9, 'spooky-season');
