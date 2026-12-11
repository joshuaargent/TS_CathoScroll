import { createServiceRoleClient } from '@/lib/supabase/admin';

export type StoredAnalyticsConsent = {
  serviceImprovement: boolean;
  sponsorMeasurement: boolean;
  updatedAt: string | null;
  version: number;
  exists: boolean;
  personalizationEnabled: boolean;
};

/**
 * Read the account's authoritative consent record through the server-only RPC.
 *
 * A stored choice is effective only when it exists and matches the current
 * disclosure version. Older records are returned as undecided rather than
 * silently granting permission under disclosures the user did not accept.
 * Client-side storage is a cache for responsive UI, never the authority for
 * whether server-side analytics collection is permitted.
 */
export async function getStoredAnalyticsConsent(userId: string): Promise<StoredAnalyticsConsent> {
  const { data, error } = await createServiceRoleClient().rpc('get_user_analytics_consent', {
    p_user_id: userId,
  });
  if (error) throw new Error('Unable to read the account analytics consent record.');
  if (typeof data !== 'object' || data === null) {
    throw new Error('The account analytics consent response is invalid.');
  }
  const value = data as Record<string, unknown>;
  if (
    typeof value.serviceImprovement !== 'boolean' ||
    typeof value.sponsorMeasurement !== 'boolean' ||
    !(value.updatedAt === null || typeof value.updatedAt === 'string') ||
    typeof value.version !== 'number' ||
    typeof value.exists !== 'boolean' ||
    typeof value.personalizationEnabled !== 'boolean'
  ) throw new Error('The account analytics consent response is invalid.');
  // Old consent versions do not authorise collection under the revised
  // disclosures. Treat them as undecided until the account makes a new choice.
  const currentConsent = value.version === 3 && value.exists === true;
  return {
    serviceImprovement: currentConsent && value.serviceImprovement,
    sponsorMeasurement: currentConsent && value.sponsorMeasurement,
    updatedAt: currentConsent ? value.updatedAt : null,
    version: 3,
    exists: currentConsent,
    personalizationEnabled: value.personalizationEnabled,
  };
}
