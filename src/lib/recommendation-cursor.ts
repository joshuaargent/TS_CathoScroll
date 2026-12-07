import type { RecommendationCursor } from '@/lib/recommendations';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Performs bounded structural validation before a recommendation cursor is
 * passed to the database. The RPC remains authoritative for account binding
 * and repeats the full validation before using any cursor values.
 */
/**
 * Validate the untrusted continuation cursor before it reaches the RPC.
 *
 * AQA-style pseudocode:
 * REQUIRE a plain object within the 64 KB serialized-size limit
 * CHECK the account ID, page state and optional model version
 * FOR each category cursor:
 *   validate its slug, weight, served count and keyset pair
 *   reject duplicate category slugs or values outside their bounds
 * RETURN true only when every field satisfies the cursor contract
 *
 * The Set provides expected O(1) duplicate checks, making validation O(C)
 * time and O(C) additional space for C category entries. The RPC repeats
 * authoritative validation and binds the cursor to auth.uid().
 */
export function isRecommendationCursor(value: unknown): value is RecommendationCursor {
  if (!isRecord(value)) return false;

  const serialized = JSON.stringify(value);
  if (typeof serialized !== 'string' || new TextEncoder().encode(serialized).byteLength > 64_000) return false;

  if (
    typeof value.userId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.userId) ||
    !Array.isArray(value.categories) ||
    value.categories.length > 200 ||
    !(value.last === null || (
      typeof value.last === 'string' &&
      value.last.length <= 100 &&
      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value.last)
    )) ||
    !Number.isInteger(value.streak) ||
    (value.streak as number) < 0 ||
    (value.streak as number) > 2 ||
    typeof value.includeCompleted !== 'boolean'
  ) {
    return false;
  }

  if (
    value.personalizationModelVersion !== undefined &&
    value.personalizationModelVersion !== null &&
    (typeof value.personalizationModelVersion !== 'string' || value.personalizationModelVersion.length > 50)
  ) {
    return false;
  }

  const seenSlugs = new Set<string>();
  for (const item of value.categories) {
    if (!isRecord(item)) return false;
    const { slug, weight, served, order, id } = item;
    if (
      typeof slug !== 'string' ||
      slug.length > 100 ||
      !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ||
      seenSlugs.has(slug) ||
      typeof weight !== 'number' ||
      !Number.isFinite(weight) ||
      weight < 1 ||
      weight > 1_000_000 ||
      !Number.isSafeInteger(served) ||
      (served as number) < 0 ||
      (served as number) > 999_999_999 ||
      !(
        (order === null && id === null) ||
        (
          Number.isInteger(order) &&
          (order as number) >= -2_147_483_648 &&
          (order as number) <= 2_147_483_647 &&
          typeof id === 'string' &&
          /^[a-zA-Z0-9-]{1,100}$/.test(id)
        )
      )
    ) {
      return false;
    }
    seenSlugs.add(slug);
  }

  return true;
}
