import { Redirect } from "expo-router";

/**
 * Where the Google sign-in lands (`fancycash://auth/callback`). The sign-in code in `lib/auth.tsx` reads the code or tokens from this URL when the browser session closes; the
 * route only has to exist so Expo Router does not show "Unmatched route", and sends the person back to the app.
 */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
