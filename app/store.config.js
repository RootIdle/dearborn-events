/**
 * App Store listing, synced to App Store Connect with EAS Metadata:
 *
 *   APPLE_REVIEW_PASSWORD=<6 digits> APPLE_REVIEW_PHONE=<+1...> npx eas-cli metadata:push
 *
 * The review password and phone come from the environment so they never land in git.
 * Copy rules (brand kit): no em dashes, nothing that reads as an official City app.
 * App Privacy answers, screenshots and the rest of the checklist: store/README.md.
 */
const disclaimer = {
  en: 'Explore Dearborn is an independent app and is not affiliated with or endorsed by the City of Dearborn. Event details come from public sources, so please confirm with the organizer.',
  ar: 'Explore Dearborn تطبيق مستقل وغير تابع لمدينة ديربورن ولا معتمد منها. تأتي تفاصيل الفعاليات من مصادر عامة، لذا يُرجى التأكد منها مع الجهة المنظمة.',
};

const en = {
  title: 'Explore Dearborn',
  subtitle: 'Local events with your friends',
  promoText: 'Find something to do in Dearborn today. Concerts, markets, festivals and city events, in English and Arabic.',
  keywords: ['things to do', 'concerts', 'festivals', 'family', 'weekend', 'michigan', 'calendar', 'markets', 'library', 'arab', 'community'],
  description: `Everything happening in Dearborn, Michigan, and which of your friends are going. Concerts, festivals, markets, library programs, family days and city events, in English and Arabic.

DISCOVER WHAT'S ON
• Live right now, what's trending today, this weekend and this month, and picks for you
• Season and holiday collections, from fall lights to Ramadan Nights
• A map of what's on, and the City of Dearborn's own calendar in one tab: events, meetings, closures and pickups
• Heart events you love and share them with one tap

GO TOGETHER
• See which friends are going (your RSVPs can stay private)
• Start a crew plan: pick a few events, let friends vote, lock the winner, set a meetup spot and share rides
• Circle: your friends' plans, check-ins and Moments, photos from events that disappear after 24 hours

YOUR DEARBORN PASSPORT
Check in at events to collect neighborhood stamps and limited season and holiday stamps, keep a monthly streak, and see how you rank with friends.

NEVER MISS A CHANGE
Reminders before events you're going to, a heads-up if the time or place changes, and at most two social alerts a day, never late at night.

ENGLISH AND ARABIC
The whole app in English or العربية, with a full right-to-left layout, in light or dark mode.

FOR ORGANIZERS
Host mode for event day: scan check-in codes, post updates to attendees and moderate your event wall. Boost or feature an event at exploredearborn.com/promote.

${disclaimer.en}`,
  releaseNotes: 'Explore Dearborn 2.0 is here. A whole new look that changes with the seasons, friends and crew plans, Circle and Moments, your Dearborn passport, a map, the City tab, hearts and sharing, and light and dark mode, in English and Arabic.',
};

const ar = {
  // Apple keeps a name to one listing, so the Arabic listing has its own: Explore Dearborn, in Arabic.
  title: 'اكتشف ديربورن',
  subtitle: 'فعاليات ديربورن مع أصدقائك',
  promoText: 'اكتشف ما يحدث في ديربورن اليوم. حفلات وأسواق ومهرجانات وفعاليات المدينة، بالعربية والإنجليزية.',
  keywords: ['ديربورن', 'فعاليات', 'مهرجانات', 'حفلات', 'عائلة', 'ميشيغان', 'أسواق', 'مكتبة', 'عطلة', 'عرب', 'مجتمع', 'ديترويت'],
  description: `كل ما يحدث في ديربورن، ميشيغان، ومن من أصدقائك ذاهب. حفلات ومهرجانات وأسواق وبرامج المكتبة وأيام العائلة وفعاليات المدينة، بالعربية والإنجليزية.

اكتشف ما يحدث
• ما يحدث الآن، والأكثر رواجاً اليوم وفي عطلة نهاية الأسبوع وهذا الشهر، واختيارات لك
• مجموعات المواسم والأعياد، من أضواء الخريف إلى ليالي رمضان
• خريطة لما يحدث، وتقويم مدينة ديربورن في تبويب واحد: الفعاليات والاجتماعات والإغلاقات ومواعيد الجمع
• أعجب بالفعاليات وشاركها بلمسة واحدة

اذهبوا معاً
• شاهد من من أصدقائك ذاهب (ويمكنك إبقاء حضورك خاصاً)
• ابدأ خطة مع أصدقائك: اختر بعض الفعاليات، دعهم يصوّتون، ثبّت الاختيار، حدّد مكان اللقاء وتشاركوا السيارات
• الدائرة: خطط أصدقائك وحضورهم ولحظاتهم، صور من الفعاليات تختفي بعد 24 ساعة

جواز ديربورن الخاص بك
سجّل حضورك في الفعاليات لتجمع أختام الأحياء وأختام المواسم والأعياد المحدودة، وحافظ على سلسلتك الشهرية، وقارن ترتيبك مع أصدقائك.

لا يفوتك أي تغيير
تذكير قبل الفعاليات التي ستحضرها، وتنبيه إذا تغيّر الوقت أو المكان، وتنبيهان اجتماعيان في اليوم كحد أقصى، ولا شيء في وقت متأخر من الليل.

بالعربية والإنجليزية
التطبيق كاملاً بالعربية أو بالإنجليزية، مع تصميم كامل من اليمين إلى اليسار، بالوضع الفاتح أو الداكن.

للمنظّمين
وضع المنظّم ليوم الفعالية: امسح رموز الحضور، وأرسل تحديثات للحضور، وأشرف على حائط فعاليتك. عزّز فعاليتك أو اجعلها مميزة عبر exploredearborn.com/ar/promote

${disclaimer.ar}`,
  releaseNotes: 'وصل Explore Dearborn 2.0. تصميم جديد بالكامل يتغيّر مع المواسم، والأصدقاء وخطط الأصدقاء، والدائرة واللحظات، وجواز ديربورن، والخريطة، وتبويب المدينة، والإعجاب والمشاركة، والوضع الفاتح والداكن، بالعربية والإنجليزية.',
};

const urls = (lang) => ({
  marketingUrl: lang === 'ar' ? 'https://exploredearborn.com/ar/' : 'https://exploredearborn.com',
  supportUrl: 'https://exploredearborn.com/support/',
  privacyPolicyUrl: 'https://exploredearborn.com/privacy/',
});

/**
 * Screenshots, 1290 x 2796 (Apple's 6.7"/6.9" iPhone size), in store/screenshots/<lang>, uploaded in file-name
 * order. Taken from TestFlight builds with real events. A push replaces what's in App Store Connect.
 */
const shots = (lang) => {
  const dir = `store/screenshots/${lang}`;
  return { APP_IPHONE_67: require('fs').readdirSync(`${__dirname}/${dir}`).filter((f) => f.endsWith('.png')).sort().map((f) => `./${dir}/${f}`) };
};

module.exports = {
  configVersion: 0,
  apple: {
    copyright: `${new Date().getFullYear()} Explore Dearborn LLC`,
    categories: ['LIFESTYLE', 'ENTERTAINMENT'],
    info: {
      'en-US': { ...en, ...urls('en'), screenshots: shots('en') },
      'ar-SA': { ...ar, ...urls('ar'), screenshots: shots('ar') },
    },
    // Age rating: answered in App Store Connect. Apple added questions (social media, etc.) that EAS Metadata
    // cannot send yet, and a partial answer makes the whole push fail. Answers: store/README.md.
    // The App Store version this listing is for; matches app.json's version (and the builds).
    version: require('./app.json').expo.version,
    release: { automaticRelease: false },
    review: {
      firstName: 'Walid',
      lastName: 'Alhassan',
      email: 'hello@exploredearborn.com',
      phone: process.env.APPLE_REVIEW_PHONE,
      demoUsername: 'appreview@exploredearborn.com',
      demoPassword: process.env.APPLE_REVIEW_PASSWORD,
      demoRequired: true,
      notes: `No account is needed to browse. On first launch, onboarding asks for a language, then a birth year (13+ only); tap "Just browse" to skip signing in.

Sign in: Apple, Google, or a 6-digit code sent by email. The demo account skips the email: on the sign-in screen enter appreview@exploredearborn.com, tap Continue with email, then type the 6-digit password above in the code field. The demo account already has a username.

Account deletion: Me > Settings (gear) > Delete account.

User content and moderation (Guideline 1.2): signed-in people can post short text to friends (Circle), photos from events that expire after 24 hours (Moments), and posts on an event's wall (only people with an RSVP to that event can see it). There are no direct messages. Every post has a "..." menu to Report, Mute or Block the author; blocking hides both people from each other everywhere and ends any friendship. A blocked-words filter in English and Arabic refuses offensive text, and a post with 3 reports is hidden automatically until we review it. Reports appear in our admin portal, where we remove the post and can suspend the account; we act within 24 hours. Friends are added by username request and must accept. Accounts under 18 get private RSVPs, no ride sharing and no location stored with check-ins; adults cannot send friend requests to them. Our Terms (exploredearborn.com/terms/) have a zero-tolerance policy for objectionable content.

Location: used only when the person taps "Check in here" at an event that is on now (to confirm they're within 300 m) or "Near me" on the Map. It is never tracked in the background. Camera: for taking a Moment photo and, for event organizers, scanning check-in codes in Host mode. Host mode only appears for organizer staff.

Language: Me > Settings > Language switches the whole app to Arabic (right-to-left).

Event data comes from public calendars (the City of Dearborn, the library, local venues) and from organizers, reviewed by us before publishing. The app is independent and not affiliated with the City; this is stated in the app (City tab), the listing and the website.

Boosted and featured events are paid placements sold on our website, not in the app.`,
    },
  },
};
