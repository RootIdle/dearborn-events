/** App identity and outbound links. Placeholders until the name/domain are chosen. */
export const App = {
  name: 'Dearborn Events',
  city: 'Dearborn, MI',
  contactEmail: 'hello@example.com', // TODO: real support address
  sponsorUrl: 'https://example.com/advertise', // TODO: Stripe sponsor page
  privacyUrl: 'https://example.com/privacy', // TODO: required by the App Store
  termsUrl: 'https://example.com/terms',
  /** Website for shareable event links (https://<domain>/e/<id>). null = app-only links until the domain exists. */
  webUrl: null as string | null,
} as const;
