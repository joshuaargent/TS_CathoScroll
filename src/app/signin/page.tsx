'use client';

import { SigninForm } from '@/components/auth/SigninForm';

const allowedReturnPathRoots = [
  '/account',
  '/bookmarks',
  '/appeal',
  '/notifications',
  '/sponsor',
  '/admin',
];

export default function SigninPage() {
  function onSignedIn() {
    const requestedPath = new URLSearchParams(window.location.search).get('next');
    let destination = '/account';

    if (requestedPath) {
      try {
        // Resolve against the current origin, then allow only known protected
        // route roots. Never pass the user-supplied URL to the navigation API.
        const candidate = new URL(requestedPath, window.location.origin);
        const isAllowedReturnPath = allowedReturnPathRoots.some(
          (root) => candidate.pathname === root || candidate.pathname.startsWith(`${root}/`)
        );

        if (candidate.origin === window.location.origin && isAllowedReturnPath) {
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
