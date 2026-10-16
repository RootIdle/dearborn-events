import { Redirect } from 'expo-router';

/** Landing route for the OAuth redirect; the sign-in screen finishes the exchange. */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
