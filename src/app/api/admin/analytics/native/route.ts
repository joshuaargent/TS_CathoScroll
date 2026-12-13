import { NextResponse } from 'next/server';
import { checkApiRateLimit, rateLimitResponseHeaders } from '@/lib/security/api-rate-limit';
import { getAnalyticsRange, isAnalyticsPeriod, type AnalyticsPeriod } from '@/lib/analytics/content-analytics';
import { createServiceRoleClient, getAdminSessionFromRequest, isSameOriginOrNativeRequest, nativeApiCorsHeaders } from '@/lib/supabase/admin';

function respond(request: Request, body: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = nativeApiCorsHeaders(request);
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  headers.set('Cache-Control', 'private, no-store');
  return NextResponse.json(body, { status, headers });
}

export function OPTIONS(request: Request) {
  const headers = nativeApiCorsHeaders(request);
  headers.set('Cache-Control', 'no-store');
  if (!headers.has('Access-Control-Allow-Origin')) return new NextResponse(null, { status: 403 });
  headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  return new NextResponse(null, { status: 204, headers });
}

export async function GET(request: Request) {
  if (!isSameOriginOrNativeRequest(request)) return respond(request, { error: 'Forbidden' }, 403);
  let session: Awaited<ReturnType<typeof getAdminSessionFromRequest>>;
  try { session = await getAdminSessionFromRequest(request); }
  catch (error) {
    console.error('Unable to verify native analytics access:', error);
    return respond(request, { error: 'Unable to verify analytics access' }, 500);
  }
  const { user, isAdmin, error: roleError } = session;
  if (!user) return respond(request, { error: 'Authentication required' }, 401);
  if (roleError) return respond(request, { error: 'Unable to verify admin access' }, 500);
  if (!isAdmin) return respond(request, { error: 'Forbidden' }, 403);

  const rateLimit = await checkApiRateLimit({ scope: 'admin:analytics:read', identifier: user.id, limit: 60, windowSeconds: 60 });
  if (!rateLimit.allowed) return respond(request, { error: rateLimit.unavailable ? 'Analytics are temporarily unavailable' : 'Too many analytics requests. Please wait.',
  }, rateLimit.unavailable ? 503 : 429, rateLimitResponseHeaders(rateLimit.retryAfterSeconds));

  const params = new URL(request.url).searchParams;
  const requestedPeriod = params.get('period');
  const period: AnalyticsPeriod = isAnalyticsPeriod(requestedPeriod ?? undefined) ? requestedPeriod : '30d';
  const { from, to } = getAnalyticsRange(period);
  let adminClient;
  try { adminClient = createServiceRoleClient(); }
  catch (error) {
    console.error('Native analytics client is unavailable:', error);
    return respond(request, { error: 'Analytics are not configured' }, 500);
  }

  const [overviewResult, seriesResult, deepDiveResult] = await Promise.all([
    adminClient.rpc('get_admin_analytics_overview', { p_actor_user_id: user.id, p_from: from.toISOString(), p_to: to.toISOString() }),
    adminClient.rpc('get_admin_analytics_series', { p_actor_user_id: user.id, p_from: from.toISOString(), p_to: to.toISOString() }),
    adminClient.rpc('get_admin_analytics_deep_dive', { p_actor_user_id: user.id, p_from: from.toISOString(), p_to: to.toISOString() }),
  ]);
  if (overviewResult.error || seriesResult.error || deepDiveResult.error || !overviewResult.data ||
      !Array.isArray(seriesResult.data) || !deepDiveResult.data || typeof deepDiveResult.data !== 'object') {
    console.error('Unable to load native analytics:', overviewResult.error?.message, seriesResult.error?.message, deepDiveResult.error?.message);
    return respond(request, { error: 'Unable to load analytics' }, 500);
  }
  return respond(request, { period, overview: overviewResult.data, series: seriesResult.data, deepDive: deepDiveResult.data });
}
