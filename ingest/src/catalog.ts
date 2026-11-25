/**
 * Who runs Dearborn's events, where they happen, and the story we tell about each:
 * a one-line "why go" and a fun fact, in English and Arabic.
 *
 * Reviewed by hand. Every fact here was checked against the organizer's own site or a
 * reliable source (Oct 2026); keep it that way. Copy voice: short and playful, no em dashes.
 * Images come from the organizer's own website first; STOCK_IMAGES (CC0) only fill in when an event has none.
 * Instagram handles are the ones linked from each organizer's own website.
 *
 * `npm run enrich` applies this to upcoming events (see enrich.ts).
 */

/** `more`: further facts, so each event at a place can have its own Did you know. */
export type Story = { why?: string; why_ar?: string; fact?: string; fact_ar?: string; more?: { fact: string; fact_ar: string }[] };

export type Organizer = {
  slug: string;
  name: string;
  website?: string;
  instagram?: string;
  facebook?: string;
  events_url?: string;
  /** Event titles this organizer runs. */
  match?: RegExp;
  /** Feeds whose every event is theirs. */
  sources?: string[];
  /** Categories whose events they run when nothing more specific matches (city meetings → the City). */
  categories?: string[];
  /** Hero image for their events that have none (copied into our storage). */
  image?: string;
  story?: Story;
};

/** `stageImage`: the venue's own photo of its stage, used for shows and concerts held there. */
export type Place = { name: string; match: RegExp; image?: string; stageImage?: string; story: Story };

export type Series = { match: RegExp; image?: string; story: Story };

export const ORGANIZERS: Organizer[] = [
  {
    slug: 'the-henry-ford',
    name: 'The Henry Ford',
    website: 'https://www.thehenryford.org',
    instagram: 'thehenryford',
    facebook: 'https://www.facebook.com/thehenryford',
    events_url: 'https://www.thehenryford.org/visit/things-to-do/calendar',
    sources: ['the-henry-ford'],
  },
  {
    slug: 'ford-center-theater',
    name: 'Michael A. Guido Theater',
    website: 'https://www.dearborntheater.com',
    instagram: 'dearbornparks',
    facebook: 'https://www.facebook.com/DearbornParksandRec',
    events_url: 'https://www.dearborntheater.com/events/',
    sources: ['ford-center-theater'],
  },
  {
    slug: 'dearborn-symphony',
    name: 'Dearborn Symphony',
    website: 'https://dearbornsymphony.org',
    instagram: 'dearbornsymphony',
    facebook: 'https://www.facebook.com/DearbornSymphony',
    events_url: 'https://dearbornsymphony.org/wp/home-2/',
    // The 2026-27 season at the Guido Theater, as titled on the theater's calendar.
    match: /dearborn symphony|forces of nature|four seasons|interstellar incredibles|the planets/i,
    story: {
      why: 'A full orchestra, minutes from home.',
      why_ar: 'أوركسترا كاملة على بُعد دقائق من بيتك.',
      fact: 'The Dearborn Symphony played its first season in 1961, started by local musicians and music teachers.',
      fact_ar: 'قدّمت أوركسترا ديربورن السيمفونية موسمها الأول عام 1961، وأسسها موسيقيون ومعلمو موسيقى من المدينة.',
    },
  },
  {
    slug: 'motor-city-brass-band',
    name: 'Motor City Brass Band',
    website: 'https://www.mcbb.org',
    instagram: 'motorcitybrass',
    facebook: 'https://www.facebook.com/MotorCityBrassBand',
    events_url: 'https://www.mcbb.org/about/performances.html',
    match: /motor city brass|horns after howls|sounds of the season|you asked for it/i,
    sources: ['motor-city-brass-band'],
    story: {
      why: 'Big brass. Bigger sound.',
      why_ar: 'نحاسيات كبيرة وصوت أكبر.',
      fact: 'It’s a British-style brass band: about 30 players, all brass and percussion, not a single woodwind.',
      fact_ar: 'فرقة نحاسية على الطريقة البريطانية: نحو 30 عازفًا على آلات نحاسية وإيقاعية فقط، بلا أي آلة نفخ خشبية.',
    },
  },
  {
    slug: 'dearborn-community-concert-band',
    name: 'Dearborn Community Concert Band',
    website: 'https://dearborncommunityconcertband.behappyaboutit.com',
    facebook: 'https://www.facebook.com/dearborncommunityconcertband/',
    events_url: 'https://dearborncommunityconcertband.behappyaboutit.com/concerts.html',
    match: /community concert band/i,
    sources: ['dearborn-community-concert-band'],
    story: {
      why: 'Your neighbors, in full band mode. Free, every time.',
      why_ar: 'جيرانك بكامل فرقتهم. مجانًا في كل مرة.',
    },
  },
  {
    slug: 'dearborn-youth-symphony',
    name: 'Dearborn Youth Symphony',
    website: 'https://dearbornyouthsymphony.org',
    match: /youth symphony/i,
    image: 'https://dearbornyouthsymphony.org/wp-content/uploads/2016/12/DYS_158-1024x683.jpg',
    story: {
      why: 'Cheer on Dearborn’s next big talents.',
      why_ar: 'شجّع المواهب الصاعدة في ديربورن.',
      fact: 'Players are ages 8 to 20, and every one of them auditioned for their seat.',
      fact_ar: 'أعمار العازفين بين 8 و20 عامًا، وكل واحد منهم خاض اختبار أداء ليحصل على مقعده.',
    },
  },
  {
    slug: 'festival-of-trees',
    name: 'Festival of Trees',
    website: 'https://www.fot.org',
    instagram: 'fotmichigan',
    facebook: 'https://www.facebook.com/fotmichigan',
    events_url: 'https://www.fot.org/event_information/',
    match: /festival of trees/i,
    image: 'https://www.fot.org/wp-content/uploads/2026-Star-Background-Version-4.png',
    story: {
      why: 'Rooms full of decorated trees, all for a good cause.',
      why_ar: 'قاعات مليئة بأشجار مزيّنة، وكلها لقضية نبيلة.',
      fact: 'This is the festival’s 42nd year. It raises money for children’s medical research at the Children’s Hospital of Michigan Foundation.',
      fact_ar: 'هذا هو العام الثاني والأربعون للمهرجان، ويجمع التبرعات لأبحاث طب الأطفال لصالح مؤسسة مستشفى الأطفال في ميشيغان.',
    },
  },
  {
    slug: 'mi-bright-lights',
    name: 'MI Bright Lights',
    website: 'https://www.mibrightlights.com',
    instagram: 'mibrightlights',
    facebook: 'https://www.facebook.com/mibrightlights',
    match: /bright lights/i,
    image: 'https://www.mibrightlights.com/wp-content/uploads/2025/08/girls.png',
    story: {
      why: 'Holiday lights from the warmth of your car.',
      why_ar: 'أضواء الأعياد وأنت في دفء سيارتك.',
      // Discover Dearborn, Fall 2026 – Winter 2027.
      fact: 'The drive-through runs two miles, with more than a million lights synced to music.',
      fact_ar: 'يمتد مسار القيادة ميلين، وفيه أكثر من مليون ضوء متزامن مع الموسيقى.',
    },
  },
  {
    slug: 'camp-dearborn',
    name: 'Camp Dearborn',
    website: 'https://www.campdearborn.com',
    instagram: 'dearbornparks',
    facebook: 'https://www.facebook.com/CampDearborn',
    events_url: 'https://www.campdearborn.com/events-activities/event-calendar',
    match: /camp dearborn|seasonal camp|campground|temporary camping/i,
    image: 'https://www.campdearborn.com/images/Homepage_Banner.jpg',
  },
  {
    slug: 'dearborn-historical-museum',
    name: 'Dearborn Historical Museum',
    website: 'https://thedhm.org',
    instagram: 'dearbornhistoricalmuseum',
    facebook: 'https://www.facebook.com/dearbornhistoricalmuseum',
    events_url: 'https://thedhm.org/events/',
    match: /historical (society|museum)(?!.*commission)|victorian/i,
    image: 'https://i0.wp.com/thedhm.org/wp-content/uploads/2026/07/commandants-quarters-2017-edited-1024x544.jpg',
  },
  {
    slug: 'dearborn-public-library',
    name: 'Dearborn Public Library',
    website: 'https://dearbornlibrary.org',
    instagram: 'dearbornlibrary',
    match: /\bfold\b|friends of the library/i,
    story: {
      why: 'Cheap books, good cause. Bring a bag.',
      why_ar: 'كتب بأسعار زهيدة لقضية جيدة. أحضر حقيبة.',
      fact: 'Every FOLD sale helps pay for Dearborn Public Library programs.',
      fact_ar: 'كل عملية بيع في سوق أصدقاء المكتبة تساعد في تمويل برامج مكتبة ديربورن العامة.',
    },
  },
  {
    slug: 'gleaners',
    name: 'Gleaners Community Food Bank',
    website: 'https://www.gleanerscfb.org',
    match: /gleaners/i,
    story: {
      why: 'Free groceries for anyone who needs them. Pass it on.',
      why_ar: 'بقالة مجانية لكل من يحتاجها. شارك الخبر.',
      fact: 'Gleaners has been fighting hunger in Southeast Michigan since 1977.',
      fact_ar: 'تكافح مؤسسة غلينرز الجوع في جنوب شرق ميشيغان منذ عام 1977.',
    },
  },
  {
    slug: 'dearborn-parks-rec',
    name: 'Dearborn Parks & Recreation',
    website: 'https://dearborn.gov/explore/parksandrec',
    instagram: 'dearbornparks',
    facebook: 'https://www.facebook.com/DearbornParksandRec',
    // Dearborn Specials is Parks & Rec's program for adults with disabilities (dearborn.gov/Specials).
    match: /dearborn specials|swim (lessons|night)|gym night|drop-in basketball|camp dearborn reservations|reservations open/i,
  },
  {
    // City business: meetings, elections, closures and service notices are run by the City itself.
    slug: 'city-of-dearborn',
    name: 'City of Dearborn',
    website: 'https://dearborn.gov',
    instagram: 'dearborngov',
    facebook: 'https://www.facebook.com/Dearborngov',
    categories: ['government', 'elections', 'city-services'],
  },
  {
    slug: 'dearborn-chamber',
    name: 'Dearborn Area Chamber of Commerce',
    website: 'https://www.dearbornareachamber.org',
    facebook: 'https://www.facebook.com/DearbornAreaChamber',
    events_url: 'https://www.dearbornareachamber.org/events/',
    sources: ['dearborn-chamber'],
    story: {
      why: 'Coffee, handshakes and local business buzz.',
      why_ar: 'قهوة ومصافحات وأخبار الأعمال المحلية.',
    },
  },
];

/**
 * Did You Know for any event: facts about Dearborn (from the Wikipedia articles on Dearborn, Fair Lane, the Ford
 * River Rouge complex, Henry Ford, The Dearborn Inn, the Islamic Center of America and the River Rouge, 2026-11-09).
 * Used once each, after the event's own, its host's and its venue's facts run out.
 */
export const DEARBORN_FACTS: { fact: string; fact_ar: string }[] = [
  { fact: "The Rouge River Trailway is growing by two miles, out to Village Road near The Henry Ford, with two new footbridges over the river.", fact_ar: "يتوسع مسار نهر روج بمقدار ميلين حتى طريق فيليج قرب متحف هنري فورد، مع جسرين جديدين للمشاة فوق النهر." },
  { fact: "Dearborn Hills, on Telegraph Road, is one of Michigan’s oldest public golf courses.", fact_ar: "ملعب ديربورن هيلز على طريق تيليجراف من أقدم ملاعب الجولف العامة في ميشيغان." },
  { fact: "Mystic Creek, right next to Camp Dearborn, has three different nine-hole championship courses.", fact_ar: "يضم ملعب ميستيك كريك، بجوار كامب ديربورن، ثلاثة ملاعب بطولات مختلفة من تسع حفر." },
  { fact: "The Center has two pools, two gyms and an indoor running track.", fact_ar: "يضم مركز ذا سنتر مسبحين وصالتي ألعاب رياضية ومسار جري داخليًا." },
  { fact: "Dearborn Specials has offered dances, swim nights and crafts for adults with disabilities for over three decades.", fact_ar: "يقدم برنامج ديربورن الخاص حفلات رقص وأمسيات سباحة وأعمالًا يدوية للبالغين من ذوي الإعاقة منذ أكثر من ثلاثة عقود." },
  { fact: "Every second-grader in Dearborn gets a lesson in the Pioneer Schoolroom at the McFadden-Ross House.", fact_ar: "يحضر كل طالب في الصف الثاني في ديربورن درسًا في الفصل الدراسي الرائد بمنزل ماكفادن-روس." },
  { fact: "The Dearborn Crystallettes are a synchronized skating team for skaters from age five through adult.", fact_ar: "فريق ديربورن كريستاليتس للتزلج المتزامن يضم متزلجين من سن الخامسة حتى البالغين." },
  { fact: "Learn to Swim at The Center has eleven levels, plus a class for adults.", fact_ar: "يضم برنامج «تعلّم السباحة» في ذا سنتر أحد عشر مستوى، إلى جانب دورة للبالغين." },
  {
    "fact": "Dearborn is named for Henry Dearborn, a Revolutionary War general who became Secretary of War under Thomas Jefferson.",
    "fact_ar": "سُميت ديربورن تيمنًا بهنري ديربورن، وهو جنرال في حرب الاستقلال أصبح وزيرًا للحربية في عهد توماس جيفرسون."
  },
  {
    "fact": "French-Canadian voyageurs called this area La Belle Fontaine, for its many springs.",
    "fact_ar": "أطلق الرحالة الفرنسيون الكنديون على هذه المنطقة اسم «لا بيل فونتين» لكثرة ينابيعها."
  },
  {
    "fact": "The name Springwells is an English take on the old French name for the area’s springs.",
    "fact_ar": "اسم «سبرينغ ويلز» صيغة إنجليزية للاسم الفرنسي القديم لينابيع المنطقة."
  },
  {
    "fact": "Dearborn’s official motto is “Home Town of Henry Ford.”",
    "fact_ar": "الشعار الرسمي لديربورن هو «مسقط رأس هنري فورد»."
  },
  {
    "fact": "Part of today’s Dearborn was once its own city, called Fordson.",
    "fact_ar": "كان جزء من ديربورن الحالية مدينة مستقلة تُدعى فوردسون."
  },
  {
    "fact": "Springwells changed its name to Fordson in December 1925.",
    "fact_ar": "غيّرت سبرينغ ويلز اسمها إلى فوردسون في ديسمبر 1925."
  },
  {
    "fact": "Today’s Dearborn was born in 1928, when voters merged Dearborn, Fordson and part of Dearborn Township.",
    "fact_ar": "وُلدت ديربورن الحالية عام 1928 حين صوّت السكان على دمج ديربورن وفوردسون وجزء من بلدة ديربورن."
  },
  {
    "fact": "In 1838 this town was a village called Dearbornville.",
    "fact_ar": "في عام 1838 كانت هذه البلدة قرية تُدعى ديربورنفيل."
  },
  {
    "fact": "The Dearbornville post office became the Dearborn post office in 1875.",
    "fact_ar": "تغير اسم مكتب بريد ديربورنفيل إلى مكتب بريد ديربورن عام 1875."
  },
  {
    "fact": "Clyde Ford was elected Dearborn’s first mayor in January 1929.",
    "fact_ar": "انتُخب كلايد فورد أول عمدة لديربورن في يناير 1929."
  },
  {
    "fact": "James Cissne is credited as the first settler in what is now west Dearborn, in 1795.",
    "fact_ar": "يُنسب إلى جيمس سيسني أنه أول مستوطن فيما يُعرف اليوم بغرب ديربورن، وكان ذلك عام 1795."
  },
  {
    "fact": "The 2020 census counted 109,976 people in Dearborn, the seventh-largest city in Michigan.",
    "fact_ar": "سجّل إحصاء 2020 في ديربورن 109,976 نسمة، لتكون سابع أكبر مدن ميشيغان."
  },
  {
    "fact": "Downtown Detroit is only about 7 miles east of Dearborn.",
    "fact_ar": "لا يبعد وسط مدينة ديترويت سوى نحو 7 أميال شرق ديربورن."
  },
  {
    "fact": "Ford Airport opened in Dearborn in 1924, with the world’s first concrete runway.",
    "fact_ar": "افتُتح مطار فورد في ديربورن عام 1924، وكان فيه أول مدرج خرساني في العالم."
  },
  {
    "fact": "On February 15, 1926, a historic airmail flight left Ford Airport for Cleveland.",
    "fact_ar": "في 15 فبراير 1926 انطلقت من مطار فورد رحلة بريد جوي تاريخية إلى كليفلاند."
  },
  {
    "fact": "The Dearborn Inn opened in 1931 as one of the world’s first airport hotels.",
    "fact_ar": "افتُتح فندق ديربورن إن عام 1931 كأحد أوائل فنادق المطارات في العالم."
  },
  {
    "fact": "Henry Ford was the first person to sign the Dearborn Inn’s guestbook.",
    "fact_ar": "كان هنري فورد أول من وقّع في سجل ضيوف فندق ديربورن إن."
  },
  {
    "fact": "In 1937 the Dearborn Inn became the nation’s first hotel with air conditioning.",
    "fact_ar": "في عام 1937 أصبح فندق ديربورن إن أول فندق مكيف في البلاد."
  },
  {
    "fact": "The Dearborn Inn was the first hotel in Michigan with direct-dial phones for guests, in 1961.",
    "fact_ar": "كان فندق ديربورن إن عام 1961 أول فندق في ميشيغان يوفر لضيوفه هواتف بالاتصال المباشر."
  },
  {
    "fact": "Henry and Clara Ford’s Fair Lane estate covered 1,300 acres along the Rouge River.",
    "fact_ar": "امتدت ضيعة فير لين الخاصة بهنري وكلارا فورد على 1,300 فدان بمحاذاة نهر روج."
  },
  {
    "fact": "Fair Lane is named after an area in Cork, Ireland, where Henry Ford’s adoptive grandfather was born.",
    "fact_ar": "سُميت فير لين على اسم منطقة في كورك بأيرلندا وُلد فيها جد هنري فورد بالتبني."
  },
  {
    "fact": "The Fair Lane mansion has 56 rooms and 31,000 square feet.",
    "fact_ar": "يضم قصر فير لين 56 غرفة على مساحة 31,000 قدم مربع."
  },
  {
    "fact": "At Fair Lane’s “Path of the Setting Sun” meadow, the summer solstice sunset shines through a gap in the trees.",
    "fact_ar": "في مرج «درب الشمس الغاربة» في فير لين، يتسلل ضوء غروب الانقلاب الصيفي عبر فجوة بين الأشجار."
  },
  {
    "fact": "Fair Lane became a National Historic Landmark in 1966.",
    "fact_ar": "أصبحت فير لين معلمًا تاريخيًا وطنيًا عام 1966."
  },
  {
    "fact": "The Ford Rouge complex stretches 1.5 miles by 1 mile and has 93 buildings.",
    "fact_ar": "يمتد مجمع فورد روج على مساحة 1.5 ميل في ميل واحد ويضم 93 مبنى."
  },
  {
    "fact": "The Ford Rouge complex has 100 miles of railroad track inside it.",
    "fact_ar": "يضم مجمع فورد روج في داخله 100 ميل من السكك الحديدية."
  },
  {
    "fact": "At its peak, the Rouge employed as many as 100,000 people.",
    "fact_ar": "في ذروة نشاطه، وظّف مجمع روج ما يصل إلى 100,000 شخص."
  },
  {
    "fact": "A Rouge truck plant has more than 10 acres of living plants growing on its roof.",
    "fact_ar": "يغطي سطح أحد مصانع الشاحنات في روج أكثر من 10 أفدنة من النباتات الحية."
  },
  {
    "fact": "Artist Diego Rivera studied the Rouge in 1932 for his famous Detroit Industry Murals.",
    "fact_ar": "درس الفنان دييغو ريفيرا مجمع روج عام 1932 من أجل جدارياته الشهيرة «صناعة ديترويت»."
  },
  {
    "fact": "The Ford Rouge complex was named a National Historic Landmark in 1978.",
    "fact_ar": "صُنف مجمع فورد روج معلمًا تاريخيًا وطنيًا عام 1978."
  },
  {
    "fact": "The last 1.5 miles of the Rouge River were widened and dredged so freighters could reach Ford’s plant.",
    "fact_ar": "جرى توسيع وتعميق آخر 1.5 ميل من نهر روج لتصل سفن الشحن إلى مصنع فورد."
  },
  {
    "fact": "The last vehicle built at Dearborn Assembly, in 2004, was a Mustang GT convertible.",
    "fact_ar": "كانت آخر سيارة صُنعت في مصنع ديربورن للتجميع عام 2004 من طراز موستانغ جي تي المكشوفة."
  },
  {
    "fact": "The electric F-150 Lightning was built at the Rouge Electric Vehicle Center right here in Dearborn.",
    "fact_ar": "صُنعت شاحنة F-150 لايتنينغ الكهربائية في مركز روج للمركبات الكهربائية هنا في ديربورن."
  },
  {
    "fact": "The Rouge glass plant, finished in 1925, is 760 feet long.",
    "fact_ar": "يبلغ طول مصنع الزجاج في روج، الذي اكتمل عام 1925، نحو 760 قدمًا."
  },
  {
    "fact": "In their heyday, Ford Rouge bus tours drew about a million visitors a year.",
    "fact_ar": "في أوج شعبيتها، اجتذبت جولات الحافلات في مصنع روج نحو مليون زائر سنويًا."
  },
  {
    "fact": "Henry Ford was born on July 30, 1863, on a farm in what is now Dearborn.",
    "fact_ar": "وُلد هنري فورد في 30 يوليو 1863 في مزرعة تقع فيما يُعرف اليوم بديربورن."
  },
  {
    "fact": "Henry Ford’s childhood home stood near today’s Ford and Greenfield Roads.",
    "fact_ar": "كان منزل طفولة هنري فورد قريبًا من تقاطع طريقي فورد وغرينفيلد الحاليين."
  },
  {
    "fact": "Henry Ford went to a one-room school and never attended high school.",
    "fact_ar": "درس هنري فورد في مدرسة من غرفة واحدة ولم يلتحق بالمدرسة الثانوية قط."
  },
  {
    "fact": "At age 12, Henry Ford saw a steam road engine, the first vehicle he’d seen that wasn’t pulled by horses.",
    "fact_ar": "في الثانية عشرة من عمره، رأى هنري فورد محركًا بخاريًا يسير على الطريق، وكان أول مركبة يراها لا تجرها الخيول."
  },
  {
    "fact": "Henry Ford test-drove his first car, the Quadricycle, on June 4, 1896.",
    "fact_ar": "جرّب هنري فورد أول سيارة له، «كواد ريسايكل»، في 4 يونيو 1896."
  },
  {
    "fact": "The Model T debuted on October 1, 1908, at a price of $825.",
    "fact_ar": "ظهرت سيارة موديل تي لأول مرة في 1 أكتوبر 1908 بسعر 825 دولارًا."
  },
  {
    "fact": "Ford announced its famous $5 daily wage on January 5, 1914.",
    "fact_ar": "أعلنت فورد أجرها اليومي الشهير البالغ 5 دولارات في 5 يناير 1914."
  },
  {
    "fact": "Fordson Island in the Rouge River is 8.4 acres and was created in 1922.",
    "fact_ar": "تبلغ مساحة جزيرة فوردسون في نهر روج 8.4 أفدنة، وقد أُنشئت عام 1922."
  },
  {
    "fact": "Camp Dearborn opened on July 4, 1948, about 35 miles from the city.",
    "fact_ar": "افتُتح كامب ديربورن في 4 يوليو 1948 على بعد نحو 35 ميلًا من المدينة."
  },
  {
    "fact": "The Ford Rotunda, a famous Dearborn attraction, burned down in November 1962.",
    "fact_ar": "احترق مبنى فورد روتوندا، أحد معالم ديربورن الشهيرة، في نوفمبر 1962."
  },
  {
    "fact": "Fairlane Town Center opened on March 2, 1976.",
    "fact_ar": "افتُتح مركز فيرلين تاون سنتر في 2 مارس 1976."
  },
  {
    "fact": "Dearborn’s Arab American National Museum is the first in the world devoted to Arab American history and culture.",
    "fact_ar": "المتحف العربي الأمريكي الوطني في ديربورن هو الأول في العالم المخصص لتاريخ العرب الأمريكيين وثقافتهم."
  },
  {
    "fact": "The Arab American National Museum created the Arab American Book Award in 2006.",
    "fact_ar": "أطلق المتحف العربي الأمريكي الوطني جائزة الكتاب العربي الأمريكي عام 2006."
  },
  {
    "fact": "In the 2020 census, 54.5% of Dearborn residents reported Middle Eastern or North African ancestry.",
    "fact_ar": "في إحصاء 2020، أفاد 54.5% من سكان ديربورن بأن أصولهم من الشرق الأوسط أو شمال أفريقيا."
  },
  {
    "fact": "Lebanese is the most reported ancestry in Dearborn.",
    "fact_ar": "الأصول اللبنانية هي الأكثر ذكرًا بين سكان ديربورن."
  },
  {
    "fact": "The Islamic Center of America, founded in 1949, has been at 19500 Ford Road since 2005.",
    "fact_ar": "انتقل المركز الإسلامي في أمريكا، الذي تأسس عام 1949، إلى 19500 طريق فورد عام 2005."
  },
  {
    "fact": "The Islamic Center of America’s outer dome rises 150 feet, and the building holds more than 3,000 worshippers.",
    "fact_ar": "ترتفع القبة الخارجية للمركز الإسلامي في أمريكا 150 قدمًا، ويتسع المبنى لأكثر من 3,000 مصلٍّ."
  },
  {
    "fact": "Hines Park, a 2,300-acre park, follows the Middle Rouge from Northville to Dearborn.",
    "fact_ar": "يمتد متنزه هاينز، البالغة مساحته 2,300 فدان، بمحاذاة نهر روج الأوسط من نورثفيل إلى ديربورن."
  },
  {
    "fact": "The U.S. Army’s Detroit Arsenal stood in Dearborn from 1833 to 1875.",
    "fact_ar": "بقي مستودع أسلحة ديترويت التابع للجيش الأمريكي في ديربورن من عام 1833 حتى 1875."
  },
  {
    "fact": "Springwells Township was established on January 5, 1818.",
    "fact_ar": "تأسست بلدة سبرينغ ويلز في 5 يناير 1818."
  },
  {
    "fact": "Springwells officially became a city on April 7, 1924.",
    "fact_ar": "أصبحت سبرينغ ويلز مدينة رسميًا في 7 أبريل 1924."
  },
  {
    "fact": "The village of Dearborn incorporated in 1893.",
    "fact_ar": "تأسست قرية ديربورن رسميًا عام 1893."
  }
];

/**
 * An event page the feed can't express. Replaces those fields on every import, so check the source if it changes.
 * Visit with Santa: the feed lists only the morning session, no members-only days and no ticket link.
 */
const SPECIALS_NOTE =
  'Part of Dearborn Specials, the city’s program for adults with disabilities and their loved ones, run by Dearborn Parks & Recreation for over three decades. Register at least 48 hours ahead at dearborn.gov/specials or 313-943-2356 (dances need no registration). The schedule is subject to change.';

/** `fill`: only where the listing has nothing useful of its own (an empty description, or just a place name). From Discover Dearborn, Fall 2026 – Winter 2027. */
export const EVENT_OVERRIDES: { source: string; title: RegExp; patch: Record<string, unknown>; fill?: Record<string, unknown> }[] = [
  {
    source: 'dearborn-city-calendar',
    title: /^MI Bright Lights Light Fest/i,
    patch: { hours_text: '6 – 10 PM', ticket_url: 'https://www.mibrightlights.com', price_text: 'Tickets online or at the gate, while they last' },
    fill: {
      description:
        'MI Bright Lights returns to Camp Dearborn, bigger and brighter than ever: a two-mile drive through dazzling holiday displays with more than a million synchronized lights and festive music. It starts at the Canteen’s “Holiday House,” with a show every 15 minutes featuring lasers, lights and storytelling.\n\nNightly 6 – 10 PM, November 13 through December 30.',
    },
  },
  { source: 'dearborn-city-calendar', title: /^Dearborn Specials Pizza/i, patch: { price_text: '$13' }, fill: { description: `Pizza & Bingo in the Wet Rooms at The Center.\n\n${SPECIALS_NOTE}` } },
  { source: 'dearborn-city-calendar', title: /^Dearborn Specials (Christmas |Holiday )?Craft Night/i, patch: { price_text: '$12, includes materials and snacks' }, fill: { description: `Holiday Craft Night in the Wet Rooms at The Center.\n\n${SPECIALS_NOTE}` } },
  { source: 'dearborn-city-calendar', title: /^Dearborn Specials Dance/i, patch: { price_text: '$5, caregivers included' }, fill: { description: `A dance in Studio A at The Center.\n\n${SPECIALS_NOTE}` } },
  { source: 'dearborn-city-calendar', title: /^Dearborn Specials Art Daze/i, patch: { price_text: '$15, all materials included' }, fill: { description: `Art Daze in the Kosch Activity Room at The Center.\n\n${SPECIALS_NOTE}` } },
  {
    source: 'the-henry-ford',
    title: /^visit with santa$/i,
    patch: {
      starts_at: '2026-11-20T14:30:00.000Z',
      ends_at: '2026-11-20T21:00:00.000Z',
      ticket_url: 'https://www.thehenryford.org/visit/things-to-do/calendar/visit-with-santa',
      price_text: 'Free for members or with museum admission.',
      sessions: [
        ...['20', '21', '22'].map((d) => ({ starts_at: `2026-11-${d}T14:30:00.000Z`, ends_at: `2026-11-${d}T21:00:00.000Z`, all_day: false, status: 'scheduled', label: 'Members only · Cookie break 12:30–1:30' })),
        ...['2026-11-27', '2026-11-28', '2026-11-29', '2026-12-04', '2026-12-05', '2026-12-06'].map((d) => ({ starts_at: `${d}T14:30:00.000Z`, ends_at: `${d}T21:00:00.000Z`, all_day: false, status: 'scheduled', label: 'Cookie break 12:30–1:30' })),
      ],
      description:
        "Kick off your holiday celebrations with a visit with history's greatest toymaker. Find Santa in the **Arctic Alcove**, nestled inside the Heroes of the Sky exhibit at Henry Ford Museum of American Innovation. Guests can join the line near the iconic 1925 Fokker Tri-Motor Airplane as they await their visit with Santa.\n\n" +
        "**Santa's Schedule**\n\n**Exclusively for Members**\nNovember 20-22: 9:30 a.m.-12:30 p.m., 1:30-4 p.m.\n\n**Public Dates**\nNovember 27-29, December 4-6: 9:30 a.m.-12:30 p.m., 1:30-4 p.m.\n\n" +
        '**Helpful Tips**\nPlease arrive no later than 3:30 p.m. to ensure a visit with Santa before he leaves at 4 p.m. Santa will be taking a cookie break from 12:30 to 1:30 p.m. daily.\n\n' +
        '**Exclusive Member Magic**\nDuring Member Appreciation Days, November 20-22, members receive a complimentary digital photo to commemorate this beloved holiday tradition. **New this year:** members will also receive a printed copy as a treasured keepsake.\n\n' +
        'Not a member yet? Membership includes free general admission to Henry Ford Museum of American Innovation and Greenfield Village, plus discounts on shopping and dining, early access to tickets for signature events, free parking and more.',
    },
  },
];

/** Matched against the venue name + address. First match wins. */
export const PLACES: Place[] = [
  {
    name: 'Greenfield Village',
    match: /greenfield village/i,
    story: {
      fact: 'Henry Ford moved Thomas Edison’s Menlo Park laboratory and the Wright brothers’ bicycle shop here, and the village opened to the public in 1933.',
      fact_ar: 'نقل هنري فورد إلى هنا مختبر توماس إديسون في مينلو بارك ومتجر الدراجات الخاص بالأخوين رايت، وافتُتحت القرية للجمهور عام 1933.',
      more: [
        { fact: 'Noah Webster finished his American dictionary in a house that now stands in the village.', fact_ar: 'أنهى نوح ويبستر قاموسه الأمريكي في منزل يقع اليوم داخل القرية.' },
        { fact: 'You can ride in a real Ford Model T here.', fact_ar: 'يمكنك هنا ركوب سيارة فورد موديل تي حقيقية.' },
        { fact: 'H.J. Heinz’s house, where his food business began, was moved here.', fact_ar: 'نُقل إلى هنا منزل إتش جيه هاينز الذي بدأت منه تجارته الغذائية.' },
        { fact: 'The courthouse where a young Abraham Lincoln practiced law stands here.', fact_ar: 'تقع هنا قاعة المحكمة التي مارس فيها أبراهام لينكولن المحاماة في شبابه.' },
      ],
    },
  },
  {
    name: 'Henry Ford Museum of American Innovation',
    match: /henry ford museum|20900 oakwood/i,
    story: {
      fact: 'The museum is home to the Montgomery bus where Rosa Parks refused to give up her seat in 1955.',
      fact_ar: 'يضم المتحف حافلة مونتغمري التي رفضت فيها روزا باركس التخلي عن مقعدها عام 1955.',
      more: [
        { fact: 'The chair Abraham Lincoln was sitting in at Ford’s Theatre is on display here.', fact_ar: 'يُعرض هنا الكرسي الذي كان أبراهام لينكولن جالسًا عليه في مسرح فورد.' },
        { fact: 'The limousine President Kennedy rode in through Dallas is in the museum’s collection.', fact_ar: 'تضم مجموعة المتحف السيارة التي استقلها الرئيس كينيدي في دالاس.' },
        { fact: 'Buckminster Fuller’s round, futuristic Dymaxion House is inside the museum.', fact_ar: 'يضم المتحف منزل ديماكسيون الدائري المستقبلي الذي صممه باكمنستر فولر.' },
        { fact: 'An Oscar Mayer Wienermobile is part of the museum’s collection.', fact_ar: 'تضم مجموعة المتحف إحدى سيارات أوسكار ماير الشهيرة على شكل نقانق.' },
      ],
    },
  },
  {
    name: 'Ford Community & Performing Arts Center',
    match: /15801 michigan|ford community/i,
    stageImage: 'https://www.dearborntheater.com/wp-content/uploads/2026/04/fcpac-11-1024x683.jpg',
    story: {
      fact: 'The Center’s theater is named for Michael A. Guido, Dearborn’s mayor from 1986 to 2006.',
      fact_ar: 'يحمل مسرح المركز اسم مايكل أ. غيدو، عمدة ديربورن من 1986 إلى 2006.',
    },
  },
  {
    name: 'Henry Ford Centennial Library',
    match: /16301 michigan|centennial library/i,
    story: {
      fact: 'The library was built for Henry Ford’s 100th birthday with a $3 million gift from the Ford Foundation. It opened in 1969.',
      fact_ar: 'بُنيت المكتبة احتفالًا بالذكرى المئوية لميلاد هنري فورد بمنحة قدرها 3 ملايين دولار من مؤسسة فورد، وافتُتحت عام 1969.',
    },
  },
  {
    name: 'Commandant’s Quarters',
    match: /21950 michigan|commandant/i,
    image: 'https://i0.wp.com/thedhm.org/wp-content/uploads/2026/05/CQ2026.jpg',
    story: {
      fact: 'This house was built in the 1830s for the U.S. Army’s Detroit Arsenal, and it has been a museum since 1950.',
      fact_ar: 'بُني هذا المنزل في ثلاثينيات القرن التاسع عشر لمستودع أسلحة ديترويت التابع للجيش الأمريكي، وهو متحف منذ عام 1950.',
    },
  },
  {
    name: 'McFadden-Ross House',
    match: /915 s\.? brady|mcfadden/i,
    image: 'https://i0.wp.com/thedhm.org/wp-content/uploads/2026/04/20251013-Hilberg-2-2.jpeg',
    story: {
      fact: 'This building started life in 1839 as the Detroit Arsenal’s gunpowder storehouse.',
      fact_ar: 'بدأ هذا المبنى حياته عام 1839 مخزنًا للبارود تابعًا لمستودع أسلحة ديترويت.',
    },
  },
  {
    name: 'Dearborn Ice Skating Center',
    match: /14900 ford|ice skating center|\bdisc\b/i,
    image: 'https://www.dearborniceskatingcenter.com/images/slideshows/DISC_slideshow11.jpg',
    story: {
      fact: 'DISC has two NHL-size rinks, and the main arena seats 1,500.',
      fact_ar: 'في مركز ديربورن للتزلج حلبتان بالمقاس المعتمد في دوري NHL، وتتسع الصالة الرئيسية لـ1,500 متفرج.',
    },
  },
  {
    name: 'Camp Dearborn',
    match: /camp dearborn|general motors rd/i,
    story: {
      why: 'Dearborn’s own getaway, under an hour north.',
      why_ar: 'منتجع ديربورن الخاص، على بُعد أقل من ساعة شمالًا.',
      fact: 'Camp Dearborn is a 626-acre park in Milford. The city opened it in 1948.',
      fact_ar: 'كامب ديربورن متنزه مساحته 626 فدانًا في ميلفورد، افتتحته المدينة عام 1948.',
    },
  },
];

/**
 * Checked street addresses, which replace however a feed spelled a place (feeds add Google plus codes, drop the
 * city or use the wrong ZIP). First match wins; a room named in the original is kept. `name` also corrects the name.
 */
export const VENUE_ADDRESSES: { match: RegExp; address: string; name?: string }[] = [
  { match: /camp dearborn|1700 general motors/i, address: '1700 General Motors Rd, Milford, MI 48380' },
  { match: /performance arts center/i, name: 'Ford Community & Performing Arts Center', address: '15801 Michigan Ave, Dearborn, MI 48126' },
  { match: /15801 michigan|ford community/i, address: '15801 Michigan Ave, Dearborn, MI 48126' },
  { match: /16301 michigan|centennial library/i, address: '16301 Michigan Ave, Dearborn, MI 48126' },
  { match: /16901 michigan|dearborn administrative center/i, name: 'Dearborn Administrative Center', address: '16901 Michigan Ave, Dearborn, MI 48126' },
  { match: /915 s\.? brady|mcfadden/i, address: '915 S. Brady St, Dearborn, MI 48124' },
  { match: /14900 ford|ice skating center/i, address: '14900 Ford Rd, Dearborn, MI 48126' },
];

/**
 * Place codes dearborn.gov event pages use, e.g. "(The Center)". The city calendar feed often leaves the
 * location empty, so the page check (city-pages.ts) proposes these, and nothing goes live until reviewed.
 * Codes with no physical place ("N/A", "City Event", "All Locations") are skipped. Unknown codes are reported.
 */
export const CITY_PLACE_CODES: Record<string, { name: string; address: string } | null> = {
  'The Center': { name: 'Ford Community & Performing Arts Center', address: '15801 Michigan Ave, Dearborn, MI 48126' },
  DAC: { name: 'Dearborn Administrative Center', address: '16901 Michigan Ave, Dearborn, MI 48126' },
  'Dearborn Administrative Center, Conference Room 1D': { name: 'Dearborn Administrative Center (Conference Room 1D)', address: '16901 Michigan Ave, Dearborn, MI 48126' },
  HFCL: { name: 'Henry Ford Centennial Library', address: '16301 Michigan Ave, Dearborn, MI 48126' },
  'Henry Ford Centennial Library': { name: 'Henry Ford Centennial Library', address: '16301 Michigan Ave, Dearborn, MI 48126' },
  DISC: { name: 'Dearborn Ice Skating Center', address: '14900 Ford Rd, Dearborn, MI 48126' },
  MRH: { name: 'McFadden-Ross House', address: '915 S. Brady St, Dearborn, MI 48124' },
  DPW: { name: 'Dearborn Department of Public Works', address: '2951 Greenfield Rd, Dearborn, MI' },
  'Camp Dearborn': { name: 'Camp Dearborn', address: '1700 General Motors Rd, Milford, MI 48380' },
  CD: { name: 'Camp Dearborn', address: '1700 General Motors Rd, Milford, MI 48380' },
  'N/A': null,
  'City Event': null,
  'All Locations': null,
};

/**
 * Verified fixes for mistakes in organizers' own text. Each one is checked against a reliable source
 * before it goes here (noted below); the typo check holds back anything not yet fixed or reviewed.
 */
export const TEXT_FIXES: { match: RegExp; replace: string; source: string }[] = [
  // The Guido Theater's listing for Forces of Nature (Dearborn Symphony) dropped two capital letters.
  { match: /\bCreatures of rometheus\b/g, replace: 'Creatures of Prometheus', source: 'Beethoven, The Creatures of Prometheus, Op. 43' },
  { match: /\barnival of the Animals\b/g, replace: 'Carnival of the Animals', source: 'Saint-Saëns, The Carnival of the Animals (1886)' },
  // City calendar: "TRASH PICK UP DELAYED ONE DAT REST OF THE WEEK" (it's a one-day delay).
  { match: /\bOne Dat\b/g, replace: 'One Day', source: 'The same notice elsewhere on the city calendar: "Trash Collection Delayed One Day Rest of Week"' },
  // Dearborn Area Chamber: "Location: Qimmah Coffee Hosue" (the same listing's title says Qimmah Coffee House).
  { match: /\bCoffee Hosue\b/g, replace: 'Coffee House', source: 'The Chamber listing’s own title: "November Eye Opener at Qimmah Coffee House"' },
];

/**
 * What a listing is, which decides where it shows: Discover shows only 'event'; the City tab shows the
 * whole city calendar. Venue feeds (theater, chamber) and portal events are always events.
 */
export type Kind = 'event' | 'notice' | 'observance';

// Things to attend, even on a holiday ("Veterans Day Ceremony", "Thanksgiving Hockey Tournament").
const ATTENDABLE = /\b(ceremony|tournament|concert|festival|fest|parade|celebration|market|party|show|run|walk|5k|fair|dinner|breakfast|lunch|lecture|class|workshop|open house|craft|dance|bingo|tree lighting|performance)\b/i;
const HOLIDAY = /\b(diwali|hanukkah|kwanzaa|christmas (eve|day)|new year'?s (eve|day)|thanksgiving|veterans day|memorial day|labor day|independence day|juneteenth|pearl harbor|(winter|spring|summer|fall) begins|daylight saving|national day of giving|small business saturday|mother'?s day|father'?s day|easter|eid|ramadan|rosh hashanah|yom kippur|lunar new year|halloween)\b/i;
// City business that isn't something to go to.
const NOTICE = /\b(closed|closes|closure|hours|trash|recycl\w*|leaf|yard waste|collection|pick ?up|deadline|due|bills? issued|tax(es)?|last day|reservations?|siren|nominations|ballots?|registration|distribution|distributed|food pantry)\b/i;
// "Open" is only a notice when a facility is named ("DISC Open", "The Center Open"), not "Holiday Market Opens".
const FACILITY_OPEN = /\b(disc|center|dac|courts?|librar(y|ies)|yard|park)\b[^]*\bopen\b|\bopen\b[^]*\b(disc|center|dac|courts?|librar(y|ies)|yard)\b/i;
const CIVIC_CATEGORIES = ['government', 'city-services', 'elections', 'food-help'];

export function kindOf(title: string, categorySlug: string | null, sourceSlug: string): Kind {
  if (sourceSlug === 'us-holidays') return 'observance';
  // The Mayor's neighborhood walks: city business, on the City tab.
  if (sourceSlug === 'mayors-neighborhood-walks') return 'notice';
  // The city's own magazine lists meetings too: those are city business.
  if (sourceSlug === 'dearborn-magazine') return CIVIC_CATEGORIES.includes(categorySlug ?? '') ? 'notice' : 'event';
  if (sourceSlug !== 'dearborn-city-calendar') return 'event';
  if (CIVIC_CATEGORIES.includes(categorySlug ?? '')) return 'notice';
  if (NOTICE.test(title) || FACILITY_OPEN.test(title)) return 'notice';
  // A holiday starting or ending ("Hanukkah Festival of Lights (Begins at Sundown)") is the day itself.
  if (HOLIDAY.test(title) && (/\b(begins|ends|sundown)\b/i.test(title) || !ATTENDABLE.test(title))) return 'observance';
  return 'event';
}

/** Event series and days of the year that need no organizer. Matched against the title. */
export const SERIES: Series[] = [
  {
    // The city's own Wanderlights page (dearborn.gov/wanderlights), Nov 2026.
    match: /wanderlights/i,
    image: 'https://dearborn.gov/sites/default/files/styles/block_card_image/public/2026-10/DW25-13_websize.jpg',
    story: {},
  },
  {
    match: /nutcracker/i,
    story: {
      why: 'Sugar Plum season is officially here.',
      why_ar: 'موسم جنية السكر بدأ رسميًا.',
      fact: 'Tchaikovsky’s Nutcracker premiered in St. Petersburg in 1892, and critics didn’t love it at first.',
      fact_ar: 'عُرض باليه كسارة البندق لتشايكوفسكي لأول مرة في سانت بطرسبرغ عام 1892، ولم يُعجب النقاد في البداية.',
    },
  },
  {
    match: /hockey/i,
    image: 'https://www.dearborniceskatingcenter.com/images/slideshows/DISC_slideshow11.jpg',
    story: { why: 'Fast skates, loud fans, holiday hockey.', why_ar: 'تزلج سريع وجمهور صاخب وهوكي العيد.' },
  },
  {
    match: /diwali/i,
    story: {
      why: 'Light a lamp and share the sweets.',
      why_ar: 'أشعل قنديلًا ووزّع الحلوى.',
      fact: 'Diwali, the festival of lights, celebrates light winning over darkness.',
      fact_ar: 'ديوالي، مهرجان الأنوار، احتفال بانتصار النور على الظلام.',
    },
  },
  {
    match: /hanukkah/i,
    story: {
      why: 'Eight nights of candles, latkes and dreidel.',
      why_ar: 'ثماني ليالٍ من الشموع واللاتكس ولعبة الدريدل.',
      fact: 'Hanukkah lasts eight nights, with one more candle lit each night.',
      fact_ar: 'يستمر عيد الحانوكا ثماني ليالٍ، وتُضاء شمعة إضافية كل ليلة.',
    },
  },
  {
    match: /kwanzaa/i,
    story: {
      why: 'Seven days, seven principles, one big feast.',
      why_ar: 'سبعة أيام وسبعة مبادئ ووليمة كبيرة.',
      fact: 'Kwanzaa was created in 1966 and runs seven days, one for each of its seven principles.',
      fact_ar: 'أُطلق احتفال كوانزا عام 1966، ويستمر سبعة أيام، يومًا لكل مبدأ من مبادئه السبعة.',
    },
  },
  {
    match: /daylight saving/i,
    story: {
      why: 'An extra hour of sleep. You’re welcome.',
      why_ar: 'ساعة نوم إضافية. على الرحب والسعة.',
      fact: 'It’s also a good day to test your smoke alarm batteries.',
      fact_ar: 'وهو يوم مناسب أيضًا لفحص بطاريات أجهزة إنذار الحريق.',
    },
  },
  {
    match: /winter begins/i,
    story: {
      why: 'Longest night of the year. Blanket, cocoa, done.',
      why_ar: 'أطول ليلة في السنة. بطانية وكاكاو ساخن.',
      fact: 'The first day of winter is the shortest day of the year. It’s all longer days from here.',
      fact_ar: 'أول أيام الشتاء هو أقصر يوم في السنة، وبعده تبدأ الأيام بالطول.',
    },
  },
  {
    match: /veterans day/i,
    story: {
      why: 'Know a veteran? Today’s the day to say thanks.',
      why_ar: 'هل تعرف أحد المحاربين القدامى؟ اليوم يوم شكره.',
      fact: 'Veterans Day falls on November 11, the day World War I fighting ended in 1918.',
      fact_ar: 'يوافق يوم المحاربين القدامى 11 نوفمبر، اليوم الذي توقف فيه القتال في الحرب العالمية الأولى عام 1918.',
    },
  },
  {
    match: /pearl harbor/i,
    story: {
      why: 'A quiet moment for those who served.',
      why_ar: 'لحظة هادئة لتذكّر من خدموا.',
      fact: 'The attack on Pearl Harbor on December 7, 1941 brought the U.S. into World War II.',
      fact_ar: 'أدخل الهجوم على بيرل هاربر في 7 ديسمبر 1941 الولايات المتحدة الحرب العالمية الثانية.',
    },
  },
  {
    match: /small business saturday/i,
    story: {
      why: 'Shop local. Your favorite spots will feel it.',
      why_ar: 'تسوّق محليًا، وستشعر محلاتك المفضلة بالفرق.',
      fact: 'Small Business Saturday started in 2010, the Saturday after Thanksgiving.',
      fact_ar: 'بدأ سبت الأعمال الصغيرة عام 2010، ويكون في السبت التالي لعيد الشكر.',
    },
  },
  {
    match: /early voting/i,
    story: {
      fact: 'Michigan voters approved nine days of early in-person voting in 2022.',
      fact_ar: 'وافق ناخبو ميشيغان عام 2022 على تسعة أيام من التصويت الحضوري المبكر.',
    },
  },
  // U.S. holidays (sources/holidays.ts). Exact titles, so "Annual Thanksgiving Hockey Tournament" keeps its own story.
  {
    match: /^thanksgiving$/i,
    story: {
      why: 'Food, family and a long weekend.',
      why_ar: 'أكل وعائلة وعطلة طويلة.',
      fact: 'Abraham Lincoln made Thanksgiving a national holiday in 1863.',
      fact_ar: 'جعل أبراهام لينكولن عيد الشكر عطلة وطنية عام 1863.',
    },
  },
  {
    match: /^independence day$/i,
    story: {
      why: 'Fireworks, cookouts and red, white and blue.',
      why_ar: 'ألعاب نارية وشواء وألوان العلم.',
      fact: 'The Continental Congress adopted the Declaration of Independence on July 4, 1776.',
      fact_ar: 'اعتمد الكونغرس القاري إعلان الاستقلال في 4 يوليو 1776.',
    },
  },
  {
    match: /^juneteenth$/i,
    story: {
      why: 'Celebrate freedom, and learn the story behind it.',
      why_ar: 'احتفل بالحرية وتعرّف على قصتها.',
      fact: 'It marks June 19, 1865, when word of emancipation reached enslaved people in Galveston, Texas. It became a federal holiday in 2021.',
      fact_ar: 'يحيي ذكرى 19 يونيو 1865، حين وصل خبر تحرير المستعبدين إلى غالفستون في تكساس، وأصبح عطلة فدرالية عام 2021.',
    },
  },
  {
    match: /^martin luther king jr\. day$/i,
    story: {
      why: 'A day on, not a day off. Find a way to serve.',
      why_ar: 'يوم للعطاء لا للراحة فقط. ابحث عن طريقة للخدمة.',
      fact: 'It was first observed as a federal holiday in 1986.',
      fact_ar: 'احتُفل به عطلةً فدرالية لأول مرة عام 1986.',
    },
  },
  {
    match: /^memorial day$/i,
    story: {
      why: 'Remember the fallen, then gather with family.',
      why_ar: 'تذكّر من ضحّوا، ثم اجتمع مع عائلتك.',
      fact: 'Memorial Day began after the Civil War as Decoration Day, when families decorated soldiers’ graves.',
      fact_ar: 'بدأ يوم الذكرى بعد الحرب الأهلية باسم «يوم التزيين»، حين كانت العائلات تزيّن قبور الجنود.',
    },
  },
  {
    match: /^labor day$/i,
    story: {
      why: 'The unofficial last weekend of summer.',
      why_ar: 'آخر عطلة نهاية أسبوع للصيف، بشكل غير رسمي.',
      fact: 'Labor Day became a federal holiday in 1894.',
      fact_ar: 'أصبح عيد العمال عطلة فدرالية عام 1894.',
    },
  },
  {
    match: /^presidents’ day$/i,
    story: {
      why: 'A long weekend. Make a plan.',
      why_ar: 'عطلة نهاية أسبوع طويلة. خطّط لشيء ممتع.',
      fact: 'Officially, the federal holiday is still called Washington’s Birthday.',
      fact_ar: 'لا يزال الاسم الرسمي لهذه العطلة الفدرالية «عيد ميلاد واشنطن».',
    },
  },
  {
    match: /^christmas day$/i,
    story: {
      why: 'Lights, gifts and time with the people you love.',
      why_ar: 'أضواء وهدايا ووقت مع من تحب.',
      fact: 'Christmas became a U.S. federal holiday in 1870.',
      fact_ar: 'أصبح عيد الميلاد عطلة فدرالية أمريكية عام 1870.',
    },
  },
  {
    match: /^halloween$/i,
    story: { why: 'Costumes on. Candy out.', why_ar: 'البس زيّك وجهّز الحلوى.' },
  },
  {
    match: /^new year’s (eve|day)$/i,
    story: { why: 'Out with the old, in with the new.', why_ar: 'وداعًا للقديم، وأهلًا بالجديد.' },
  },
  {
    match: /first day of winter/i,
    story: { why: 'Longest night of the year. Blanket, cocoa, done.', why_ar: 'أطول ليلة في السنة. بطانية وكاكاو ساخن.' },
  },
  {
    match: /first day of spring/i,
    story: { why: 'Windows open. The parks are calling.', why_ar: 'افتح النوافذ، الحدائق تناديك.' },
  },
  {
    match: /first day of summer/i,
    story: { why: 'Longest day of the year. Stay out late.', why_ar: 'أطول يوم في السنة. ابقَ في الخارج حتى وقت متأخر.' },
  },
  {
    match: /first day of fall|fall begins/i,
    story: { why: 'Cider, sweaters and color on every street.', why_ar: 'عصير التفاح والسترات والألوان في كل شارع.' },
  },
  {
    match: /national day of giving|giving tuesday/i,
    story: { why: 'Give a little. It goes a long way here.', why_ar: 'أعطِ ولو القليل، فهو يصنع فرقًا كبيرًا هنا.' },
  },
  {
    match: /^christmas eve$/i,
    story: { why: 'Cookies out, lights on.', why_ar: 'جهّز الكعك وأشعل الأضواء.' },
  },
  {
    match: /^valentine’s day$/i,
    story: { why: 'Say it with flowers, or a really good dinner.', why_ar: 'عبّر بالورود أو بعشاء مميز.' },
  },
  {
    match: /^mother’s day$/i,
    story: { why: 'Call Mom. Brunch is a bonus.', why_ar: 'اتصل بأمك، والفطور المتأخر مكافأة.' },
  },
  {
    match: /^father’s day$/i,
    story: { why: 'Fire up the grill. Dad’s off duty.', why_ar: 'أشعل الشواية، الأب في إجازة اليوم.' },
  },
  {
    match: /^indigenous peoples’ day/i,
    story: { why: 'Honor the first people of this land.', why_ar: 'كرّم أول من سكنوا هذه الأرض.' },
  },
];

/**
 * Photos for holiday days (observances only; a real event like "Veterans Day Ceremony" keeps its own).
 * All public domain or CC0 (no attribution needed), from Openverse / Wikimedia Commons. Copied into our bucket.
 */
/**
 * Photos for the yearly events whose next date isn't announced (Date TBA, "Coming back next year"), by event key.
 * The event's own page first (the City's or the organizer's); otherwise a free (CC0) photo of the same kind of
 * event. A photo with a date printed on it (last year's poster) is never used. enrich.ts copies them into storage.
 */
export const TBA_IMAGES: Record<string, { image: string; license: string }> = {
  wanderlights: { image: 'https://dearborn.gov/sites/default/files/styles/block_card_image/public/2026-10/DW25-13_websize.jpg', license: 'City of Dearborn · https://dearborn.gov/wanderlights' },
  'dearborn-summer-market': { image: 'https://static.wixstatic.com/media/6910af_fc7bdfeb42364f8e8fe3ec3697941421~mv2.jpg/v1/fit/w_1600,h_900,al_c/6910af_fc7bdfeb42364f8e8fe3ec3697941421~mv2.jpg', license: 'Dearborn Summer Market · https://www.dearbornsummermarket.com' },
  'ramadan-nights': { image: 'https://upload.wikimedia.org/wikipedia/commons/b/b0/Lanterns_Illuminated.jpg', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Lanterns_Illuminated.jpg' },
  'community-eid-breakfast': { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Food_Served_on_lunch_on_Eid_Al-fitr.jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Food_Served_on_lunch_on_Eid_Al-fitr.jpg' },
  'memorial-day-parade': { image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/Memorial_Day_weekend_Rosehill_flags.jpg/1280px-Memorial_Day_weekend_Rosehill_flags.jpg', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Memorial_Day_weekend_Rosehill_flags.jpg' },
  'noon-years-eve': { image: 'https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9zdGF0aWMvaW1hZ2Uvd2Vic2l0ZS8yMDIyLTA0L2xyL2ZyZmlyZXdvcmtzX2luX2JlcmdhcmEtaW1hZ2Uta3liZG1vYzUuanBn.jpg', license: 'CC0 · https://www.rawpixel.com/image/6037462/photo-image-new-year-public-domain-celebration' },
  'aanm-heritage-month': { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/789_art_museum_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:789_art_museum_(Unsplash).jpg' },
};

export const HOLIDAY_IMAGES: { match: RegExp; image: string; license: string }[] = [
  { match: /diwali/i, image: 'https://live.staticflickr.com/4849/44911090145_837ce33d29_b.jpg', license: 'CC0 · https://www.flickr.com/photos/143413219@N06/44911090145' },
  { match: /^veterans day$/i, image: 'https://cdn.stocksnap.io/img-thumbs/960w/NQXUIJFCXZ.jpg', license: 'CC0 · https://stocksnap.io/photo/american-flag-NQXUIJFCXZ' },
  { match: /small business saturday/i, image: 'https://live.staticflickr.com/4477/38037160762_5caa77c3d7_b.jpg', license: 'Public domain · https://www.flickr.com/photos/41284017@N08/38037160762' },
  { match: /national day of giving|giving tuesday/i, image: 'https://live.staticflickr.com/7341/27682891592_8b0c78b46c_b.jpg', license: 'Public domain · https://www.flickr.com/photos/41284017@N08/27682891592' },
  { match: /hanukkah/i, image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/55/Christmas_Hanukkah_decoration_Pariser_Platz_2020-12-11_07.jpg/1280px-Christmas_Hanukkah_decoration_Pariser_Platz_2020-12-11_07.jpg', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Christmas_Hanukkah_decoration_Pariser_Platz_2020-12-11_07.jpg' },
  { match: /pearl harbor/i, image: 'https://live.staticflickr.com/7290/10545884496_ae1696d7c4_b.jpg', license: 'CC0 · https://www.flickr.com/photos/101561334@N08/10545884496' },
  { match: /winter begins|first day of winter/i, image: 'https://live.staticflickr.com/65535/51783534708_542cd978e7_b.jpg', license: 'Public domain · https://www.flickr.com/photos/66741228@N05/51783534708' },
  { match: /^christmas eve$/i, image: 'https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9zdGF0aWMvaW1hZ2Uvd2Vic2l0ZS8yMDIyLTA0L2xyL2ZyaG91c2VzX2hpc3RvcmljYWxfdG93bl9zdHJlZXQtaW1hZ2Uta3liYmFzb3UuanBn.jpg', license: 'CC0 · https://www.rawpixel.com/image/6022955/photo-image-christmas-public-domain-nature' },
  { match: /^christmas day$/i, image: 'https://cdn.stocksnap.io/img-thumbs/960w/3DPEHG8EOI.jpg', license: 'CC0 · https://stocksnap.io/photo/christmas-gifts-3DPEHG8EOI' },
  { match: /^new year’s eve$/i, image: 'https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9zdGF0aWMvaW1hZ2Uvd2Vic2l0ZS8yMDIyLTA0L2xyL2ZyZmlyZXdvcmtzX2luX2JlcmdhcmEtaW1hZ2Uta3liZG1vYzUuanBn.jpg', license: 'CC0 · https://www.rawpixel.com/image/6037462/photo-image-new-year-public-domain-celebration' },
  { match: /^new year’s day$/i, image: 'https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvcHg2ODU1OTQtaW1hZ2Uta3d2eGkzcDIuanBn.jpg', license: 'CC0 · https://www.rawpixel.com/image/5921670/photo-image-new-year-public-domain-celebration' },
  { match: /^martin luther king/i, image: 'https://live.staticflickr.com/7835/32953801658_c1540b2f32_b.jpg', license: 'Public domain · https://www.flickr.com/photos/148748355@N05/32953801658' },
  { match: /^valentine/i, image: 'https://cdn.stocksnap.io/img-thumbs/960w/U7HD0CO2AS.jpg', license: 'CC0 · https://stocksnap.io/photo/love-valentine%27sday-U7HD0CO2AS' },
  { match: /^presidents/i, image: 'https://live.staticflickr.com/65535/49070673026_2d5466c406_b.jpg', license: 'CC0 · https://www.flickr.com/photos/141783395@N02/49070673026' },
  { match: /first day of spring|spring begins/i, image: 'https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvcHUyMzMxNTI1LWltYWdlLWt3eXJyYnhwLmpwZw.jpg', license: 'CC0 · https://www.rawpixel.com/image/5965839/red-colorful-tulips-tulips-spring' },
  { match: /^mother’s day$/i, image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/Tulip-bouquet-vienna_%28Unsplash%29.jpg/1280px-Tulip-bouquet-vienna_%28Unsplash%29.jpg', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Tulip-bouquet-vienna_(Unsplash).jpg' },
  { match: /^memorial day$/i, image: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/Memorial_Day_weekend_Rosehill_flags.jpg/1280px-Memorial_Day_weekend_Rosehill_flags.jpg', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Memorial_Day_weekend_Rosehill_flags.jpg' },
  { match: /^father’s day$/i, image: 'https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvcHUyMzQ2MjExLWltYWdlLWt3dndoaHJpLmpwZw.jpg', license: 'CC0 · https://www.rawpixel.com/image/5914943/image-public-domain-food-free' },
  { match: /first day of summer|summer begins/i, image: 'https://live.staticflickr.com/65535/52172044198_7426e7e5c9_b.jpg', license: 'Public domain · https://www.flickr.com/photos/66741228@N05/52172044198' },
  { match: /^independence day$/i, image: 'https://live.staticflickr.com/3578/3684396632_34a663e190_b.jpg', license: 'Public domain · https://www.flickr.com/photos/10101046@N06/3684396632' },
  { match: /^labor day$/i, image: 'https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvbnMzNDU1LWltYWdlLWt3eXJ4MGN5LmpwZw.jpg', license: 'CC0 · https://www.rawpixel.com/image/5966911/picnic-blanket-hamper-utensils' },
  { match: /^indigenous peoples/i, image: 'https://live.staticflickr.com/7535/15877635235_0fae793e11_b.jpg', license: 'Public domain · https://www.flickr.com/photos/127934495@N07/15877635235' },
  { match: /^halloween$/i, image: 'https://live.staticflickr.com/65535/52475161753_0fd00bca2b_b.jpg', license: 'CC0 · https://www.flickr.com/photos/184594136@N08/52475161753' },
  { match: /^thanksgiving$/i, image: 'https://live.staticflickr.com/2699/4136809491_fe29c3093c_b.jpg', license: 'CC BY-SA · https://www.flickr.com/photos/22870477@N04/4136809491' },
  { match: /first day of fall|fall begins|first day of autumn/i, image: 'https://live.staticflickr.com/4492/37340422850_9d7e8303df_b.jpg', license: 'CC0 · https://www.flickr.com/photos/151415985@N06/37340422850' },
  { match: /daylight saving/i, image: 'https://live.staticflickr.com/7731/17623616424_2c26dac516_b.jpg', license: 'CC0 · https://www.flickr.com/photos/132795455@N08/17623616424' },
];

/**
 * Stock photos by category, for events that still have no image after the feed, the catalog and the
 * event's own page (see enrich.ts). All CC0 from Wikimedia Commons (Unsplash mirrors and Dearborn photos),
 * so no credit line is needed. Copied into our bucket. Events in a series always get the same one.
 */
export const STOCK_IMAGES: Record<string, { image: string; license: string }[]> = {
  entertainment: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Cheering_concertgoers_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Cheering_concertgoers_(Unsplash).jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Front_row_audience_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Front_row_audience_(Unsplash).jpg' },
  ],
  festivals: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Farmer%27s_Market_Produce_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Farmer%27s_Market_Produce_(Unsplash).jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Produce%2C_Farmers%27_Market_-_Twickenham_-_London%2C_UK_-_DSC07025.jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Produce%2C_Farmers%27_Market_-_Twickenham_-_London%2C_UK_-_DSC07025.jpg' },
  ],
  'arts-culture': [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/789_art_museum_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:789_art_museum_(Unsplash).jpg' },
  ],
  family: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Children_playing_by_the_map_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Children_playing_by_the_map_(Unsplash).jpg' },
  ],
  'sports-rec': [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Wanna_play%3F_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Wanna_play%3F_(Unsplash).jpg' },
  ],
  library: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Library_Books_Bookshelves_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Library_Books_Bookshelves_(Unsplash).jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Smiling_in_the_library_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Smiling_in_the_library_(Unsplash).jpg' },
  ],
  seniors: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Coffee_in_Montreal_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Coffee_in_Montreal_(Unsplash).jpg' },
  ],
  community: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Golden_park_trees_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Golden_park_trees_(Unsplash).jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Autumn_park_path_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Autumn_park_path_(Unsplash).jpg' },
  ],
  'faith-culture': [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Golden_park_trees_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Golden_park_trees_(Unsplash).jpg' },
  ],
  'food-help': [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Produce%2C_Farmers%27_Market_-_Twickenham_-_London%2C_UK_-_DSC07025.jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Produce%2C_Farmers%27_Market_-_Twickenham_-_London%2C_UK_-_DSC07025.jpg' },
  ],
  elections: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Arnaud_Jaegers_2017-05-07_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Arnaud_Jaegers_2017-05-07_(Unsplash).jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/UK_Polling_Booth_2011.JPG?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:UK_Polling_Booth_2011.JPG' },
  ],
  'city-services': [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Dearborn%2C_Michigan_skyline.jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Dearborn%2C_Michigan_skyline.jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Metro_Detroit_from_Dearborn_2022.jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Metro_Detroit_from_Dearborn_2022.jpg' },
  ],
  government: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Large_meeting_room_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Large_meeting_room_(Unsplash).jpg' },
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Chairs_in_a_meeting_room_(Unsplash).jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Chairs_in_a_meeting_room_(Unsplash).jpg' },
  ],
  default: [
    { image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Dearborn%2C_Michigan_skyline.jpg?width=1600', license: 'CC0 · https://commons.wikimedia.org/wiki/File:Dearborn%2C_Michigan_skyline.jpg' },
  ],
};

export type FacilityHours = {
  /** Open periods per weekday (0 = Sunday), 24-hour Dearborn time. A missing day is closed. */
  days: Record<string, [string, string][]>;
  /** Seasonal closures: those weekdays are closed between MM-DD dates (inclusive). */
  closed?: { days: number[]; from: string; to: string }[];
  /** How the city's closure notices name this place (JS regex, case-insensitive), e.g. "Veterans Day (DAC, Court, Libraries) CLOSED". */
  closures?: string;
  note?: string;
  source: string;
};

/**
 * Opening hours for city facilities, from the official pages (checked 2026-11-07). Matched against a venue's name
 * or address. Left out on purpose: the Ice Skating Center (dearborn.gov lists "Sunday - Saturday: 8 a.m. - 1 p.m.",
 * which contradicts its weekday line) and the DPW yard (no posted weekday hours, only third-Saturday drop-off).
 */
export const FACILITY_HOURS: { match: RegExp; hours: FacilityHours }[] = [
  {
    match: /dearborn administrative center|16901 michigan/i,
    hours: {
      days: { 1: [['08:00', '17:00']], 2: [['08:00', '17:00']], 3: [['08:00', '17:00']], 4: [['08:00', '17:00']], 5: [['08:00', '17:00']] },
      closures: '\b(DAC|Administrative)\b',
      source: 'https://dearborn.gov/government/mayors-office-city-departments/city-clerks-office',
    },
  },
  {
    match: /ford community & perform\w* arts center|15801 michigan/i,
    hours: {
      days: {
        0: [['08:00', '17:00']],
        1: [['05:30', '21:00']], 2: [['05:30', '21:00']], 3: [['05:30', '21:00']], 4: [['05:30', '21:00']], 5: [['05:30', '21:00']],
        6: [['08:00', '20:00']],
      },
      closures: '\b(The Center)\b',
      note: 'Service desk: Mon-Fri 8 AM-6 PM',
      source: 'https://dearborn.gov/thecenter',
    },
  },
  {
    match: /henry ford centennial library|16301 michigan/i,
    hours: {
      days: {
        0: [['13:00', '17:00']],
        1: [['10:00', '20:00']], 2: [['10:00', '20:00']], 3: [['10:00', '20:00']], 4: [['10:00', '20:00']],
        5: [['10:00', '17:30']], 6: [['10:00', '17:30']],
      },
      closed: [{ days: [0], from: '05-25', to: '08-31' }],
      closures: '\b(Librar(y|ies)|HFCL)\b',
      source: 'https://dearbornlibrary.org/about/',
    },
  },
];
