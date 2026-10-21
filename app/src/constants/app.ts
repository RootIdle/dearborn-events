/** App identity and outbound links. */
export const App = {
  name: 'Explore Dearborn',
  city: 'Dearborn, MI',
  contactEmail: 'hello@exploredearborn.com',
  sponsorUrl: 'https://exploredearborn.com/advertise',
  privacyUrl: 'https://exploredearborn.com/privacy',
  termsUrl: 'https://exploredearborn.com/terms',
  /** Website for shareable event links. Set to 'https://exploredearborn.com' once the site serves /e/<id> pages. */
  webUrl: null as string | null,
} as const;
