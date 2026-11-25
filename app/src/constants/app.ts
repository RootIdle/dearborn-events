/** App identity and outbound links. */
export const App = {
  name: 'Explore Dearborn',
  city: 'Dearborn, MI',
  contactEmail: 'hello@exploredearborn.com',
  /** Apple's demo account; signs in with a password instead of an emailed code (see lib/auth). */
  reviewEmail: 'appreview@exploredearborn.com',
  /** Google OAuth client IDs (public). The web one is also set in Supabase → Google; the iOS one runs the native sheet. */
  googleWebClientId: '1078197152560-6m75vt4j2fhcjcgg3tmjn41jl31n95ej.apps.googleusercontent.com',
  googleIosClientId: '1078197152560-i0cmuir2pi64o0e71q7nd6uql88rmcuu.apps.googleusercontent.com',
  /** Boost or feature an event (sold on the website, never in the app). */
  promoteUrl: 'https://exploredearborn.com/promote/?via=app',
  /** Organizers send events here; they wait in the admin portal until approved. */
  submitUrl: 'https://exploredearborn.com/submit/?via=app',
  privacyUrl: 'https://exploredearborn.com/privacy',
  termsUrl: 'https://exploredearborn.com/terms',
  /** Effective date of the Terms and Privacy Policy people agree to at sign-up; recorded on their profile. */
  termsVersion: '2026-11-24',
  /** Website for shareable event links. Set to 'https://exploredearborn.com' once the site serves /e/<id> pages. */
  webUrl: null as string | null,
  /** Universal Links / App Links domain for /events, /plans, /posts and /collections (docs/v2-spec 02 §10). */
  appDomain: 'exploredearborn.com',
} as const;
