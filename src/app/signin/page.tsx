'use client';

import { SigninForm } from '@/components/auth/SigninForm';

export default function SigninPage() {
  function onSignedIn() {
    const requestedPath = new URLSearchParams(window.location.search).get('next');
    let destination = '/account';

    if (requestedPath) {
      try {
        // Resolve against the current origin, then navigate only to the
        // validated same-origin path and components.
        const candidate = new URL(requestedPath, window.location.origin);

        if (candidate.origin === window.location.origin) {
          destination = `${candidate.pathname}${candidate.search}${candidate.hash}`;
        }
      } catch {
        // Invalid URLs fall back to the account page.
      }
    }

    // A document navigation ensures the destination reads the new Supabase
    // cookie rather than relying on potentially stale App Router state.
    window.location.replace(destination);
  }

  return (
    <main>
      <SigninForm onSignedIn={onSignedIn} />
    </main>
  );
}
