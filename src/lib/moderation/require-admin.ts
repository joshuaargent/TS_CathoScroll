import 'server-only';

import { notFound, redirect } from 'next/navigation';

import { createServiceRoleClient, getAdminSession } from '@/lib/supabase/admin';

/**
 * Enforce the server-side access boundary for administrator pages.
 *
 * AQA-style pseudocode:
 * sanitize the post-sign-in destination to a same-site path
 * retrieve the verified user and database-backed administrator role
 * IF no user: redirect to sign-in with the safe destination
 * IF role lookup failed: stop with a server error
 * IF the user is not an administrator: return not-found
 * ELSE return the user and server-only service-role client
 *
 * The role check is performed on the server; hiding admin navigation in the
 * client is presentation only and must never be treated as authorization.
 */
export async function requireAdminPage(nextPath = '/admin') {
  const safeNextPath =
    nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.includes('\\')
      ? nextPath
      : '/admin';
  const { user, isAdmin, error } = await getAdminSession();

  if (!user) {
    redirect(`/signin?next=${encodeURIComponent(safeNextPath)}`);
  }

  if (error) {
    console.error('Unable to verify admin page access:', error.message);
    throw new Error('Unable to verify admin access.');
  }


  if (!isAdmin) {
    notFound();
  }

  return {
    user,
    adminClient: createServiceRoleClient(),
  };
}
