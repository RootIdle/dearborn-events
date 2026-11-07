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
  subtitle: 'Local events & city alerts',
  promoText: 'Find something to do in Dearborn today. Concerts, markets, festivals and city events, in English and Arabic.',
  keywords: ['things to do', 'concerts', 'festivals', 'family', 'weekend', 'michigan', 'calendar', 'markets', 'library', 'arab', 'community'],
  description: `Everything happening in Dearborn, Michigan, in one simple app. Concerts, festivals, markets, library programs, family days and city events, plus the alerts that matter, like closures and election days.

DISCOVER WHAT'S ON
• See what's happening today, this weekend and what's popular
• Browse by category: entertainment, festivals and markets, arts and culture, family and kids, sports, library, seniors, community and more
• Every event shows the time, place, directions and a link to the organizer

SAVE IT. SAY YOU'RE GOING.
• Save events with one tap and find them later in your Saved tab
• Mark yourself as Interested or Going, see who else is going, and send them a heart
• Add a profile photo so friends recognize you
• Add any event to your calendar
• Share events with friends and family

CITY ALERTS
Closures, trash schedule changes, siren tests and election days, before they catch you off guard.

ENGLISH AND ARABIC
Use the whole app in English or العربية, with a full right-to-left layout.

NO ACCOUNT NEEDED
Browse every event as a guest. Sign in with Apple, Google or your email only when you want to save events or RSVP. No ad trackers and no third-party analytics.

FOR LOCAL BUSINESSES
Hosting an event? Boost it or feature it at the top of the app for 7 or 14 days. Visit exploredearborn.com/promote.

${disclaimer.en}`,
  releaseNotes: 'Welcome to Explore Dearborn! Find events, save your plans and get city alerts, in English and Arabic.',
};

const ar = {
  // Apple keeps a name to one listing, so the Arabic listing has its own: Explore Dearborn, in Arabic.
  title: 'اكتشف ديربورن',
  subtitle: 'فعاليات وتنبيهات ديربورن',
  promoText: 'اكتشف ما يحدث في ديربورن اليوم. حفلات وأسواق ومهرجانات وفعاليات المدينة، بالعربية والإنجليزية.',
  keywords: ['ديربورن', 'فعاليات', 'مهرجانات', 'حفلات', 'عائلة', 'ميشيغان', 'أسواق', 'مكتبة', 'عطلة', 'عرب', 'مجتمع', 'ديترويت'],
  description: `كل ما يحدث في ديربورن، ميشيغان، في تطبيق واحد سهل. حفلات ومهرجانات وأسواق وبرامج المكتبة وأيام العائلة وفعاليات المدينة، إضافة إلى التنبيهات المهمة مثل الإغلاقات وأيام الانتخابات.

اكتشف ما يحدث
• شاهد فعاليات اليوم وعطلة نهاية الأسبوع والأكثر شعبية
• تصفح حسب الفئة: الترفيه، المهرجانات والأسواق، الفنون والثقافة، العائلة والأطفال، الرياضة، المكتبة، كبار السن، المجتمع والمزيد
• لكل فعالية الوقت والمكان والاتجاهات ورابط الجهة المنظمة

احفظها وأخبرنا أنك ذاهب
• احفظ الفعاليات بلمسة واحدة وستجدها لاحقًا في قائمة المحفوظات
• اختر "مهتم" أو "ذاهب"، وشاهد من سيحضر وأرسل له قلبًا
• أضف صورة شخصية ليتعرّف عليك أصدقاؤك
• أضف أي فعالية إلى تقويمك
• شارك الفعاليات مع الأصدقاء والعائلة

تنبيهات المدينة
الإغلاقات وتغييرات مواعيد جمع النفايات واختبارات صفارات الإنذار وأيام الانتخابات، قبل أن تفاجئك.

بالعربية والإنجليزية
استخدم التطبيق كاملًا بالعربية أو بالإنجليزية، مع تصميم كامل من اليمين إلى اليسار.

لا حاجة إلى حساب
تصفح كل الفعاليات كضيف. سجّل الدخول عبر Apple أو Google أو بريدك الإلكتروني فقط عندما تريد حفظ الفعاليات أو تأكيد حضورك. لا متتبعات إعلانية ولا أدوات تحليل من أطراف خارجية.

لأصحاب الأعمال المحلية
هل تنظّم فعالية؟ عزّزها أو اجعلها مميزة في أعلى التطبيق لمدة 7 أو 14 يومًا. زر exploredearborn.com/ar/promote

${disclaimer.ar}`,
  releaseNotes: 'مرحبًا بك في Explore Dearborn! اكتشف الفعاليات واحفظ خططك واحصل على تنبيهات المدينة، بالعربية والإنجليزية.',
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
    copyright: `${new Date().getFullYear()} Spectecle LLC`,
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
      notes: `No account is needed to browse: tap "Explore as guest" on the welcome screen.

An account is needed to save events and RSVP (Interested / Going). Regular users sign in with Apple, Google, or a 6-digit code sent to their email. The demo account skips the email: enter appreview@exploredearborn.com, tap Continue with email, then enter the 6-digit password above in the code field.

Account deletion: Profile > Delete account (also deletes the profile photo).

User content and moderation (Guideline 1.2): signed-in people can add a profile photo and appear on an event's Going list as first name + last initial (they can hide themselves in Edit profile). On any Going list, the "..." next to a person reports their photo or name, or blocks them (blocked people disappear from each other's lists). Reports go to our admin portal and are reviewed within 24 hours; a photo reported by two different people is removed automatically right away. Hearts on people going are anonymous (only a count is shown). There is no messaging or posting. Our Terms (exploredearborn.com/terms/) have a zero-tolerance policy for objectionable content.
Language: Profile > Language switches the whole app to Arabic (right-to-left).

Event data comes from public calendars (the City of Dearborn, the library, local venues) and from organizers who submit their events on our website, reviewed by us before publishing. The app is independent and not affiliated with the City; this is stated in the app, the listing and the website.

"Featured" event cards and boosted events are paid placements sold on our website (not in the app); Featured cards carry a FEATURED label.`,
    },
  },
};
