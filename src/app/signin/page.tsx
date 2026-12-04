'use client';

import { SigninForm } from '@/components/auth/SigninForm';

export default function SigninPage() {
  function onSignedIn() {
    const requestedPath = new URLSearchParams(window.location.search).get('next');
    const destination =
      requestedPath?.startsWith('/') &&
      !requestedPath.startsWith('//') &&
      !requestedPath.includes('\\')
        ? requestedPath
        : '/account';

    // Use a document navigation so the newly established Supabase cookie is
    // read by the destination route and the account page cannot remain stale
    // in the App Router's client-side cache.
    window.location.replace(destination);
  }

  return (
    <main>
      <SigninForm onSignedIn={onSignedIn} />
    </main>
  );
}
