/** App identity and outbound links. */
export const App = {
  name: 'Explore Dearborn',
  city: 'Dearborn, MI',
  contactEmail: 'hello@exploredearborn.com',
  /** Apple's demo account; signs in with a password instead of an emailed code (see lib/auth). */
  reviewEmail: 'appreview@exploredearborn.com',
  sponsorUrl: 'https://exploredearborn.com/advertise',
  /** Organizers send events here; they wait in the admin portal until approved. */
  submitUrl: 'https://exploredearborn.com/submit/?via=app',
  privacyUrl: 'https://exploredearborn.com/privacy',
  termsUrl: 'https://exploredearborn.com/terms',
  /** Effective date of the Terms and Privacy Policy people agree to at sign-up; recorded on their profile. */
  termsVersion: '2026-10-27',
  /** Website for shareable event links. Set to 'https://exploredearborn.com' once the site serves /e/<id> pages. */
  webUrl: null as string | null,
} as const;
