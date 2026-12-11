import { NextResponse } from 'next/server';

import {
  createServiceRoleClient,
  getAdminSessionFromRequest,
  isSameOriginOrNativeRequest,
  nativeApiCorsHeaders,
} from '@/lib/supabase/admin';
import { readBoundedJson } from '@/lib/http/read-json';
import { checkApiRateLimit, rateLimitResponseHeaders } from '@/lib/security/api-rate-limit';

function respond(request: Request, body: unknown, init?: ResponseInit) {
  const headers = nativeApiCorsHeaders(request);
  headers.set('Cache-Control', 'no-store');
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  return NextResponse.json(body, { ...init, headers });
}

export function OPTIONS(request: Request) {
  const headers = nativeApiCorsHeaders(request);
  if (!headers.has('Access-Control-Allow-Origin')) return new NextResponse(null, { status: 403 });
  return new NextResponse(null, { status: 204, headers });
}

/**
 * Apply one administrator's report-review undo/redo operation.
 *
 * The request is validated in layers before the privileged RPC: origin,
 * authenticated identity, current admin role, rate limit, bounded JSON and
 * action enum. The database then enforces actor-scoped stack order and
 * stale-state conflict checks inside the transaction.
 */
export async function POST(request: Request) {
  if (!isSameOriginOrNativeRequest(request)) return respond(request, { error: 'Forbidden' }, { status: 403 });
  const { user, isAdmin, error: roleError } = await getAdminSessionFromRequest(request);
  if (!user) return respond(request, { error: 'Authentication required' }, { status: 401 });
  if (roleError) {
    console.error('Unable to verify moderation history moderator:', roleError.message);
    return respond(request, { error: 'Unable to verify admin access' }, { status: 500 });
  }
  if (!isAdmin) return respond(request, { error: 'Forbidden' }, { status: 403 });

  const rateLimit = await checkApiRateLimit({
    scope: 'admin:moderation',
    identifier: user.id,
    limit: 10,
    windowSeconds: 60,
  });
  if (!rateLimit.allowed) {
    return respond(request,
      { error: rateLimit.unavailable ? 'Administrator services are temporarily unavailable' : 'Too many administrator requests. Please wait.' },
      { status: rateLimit.unavailable ? 503 : 429, headers: rateLimitResponseHeaders(rateLimit.retryAfterSeconds) },
    );
  }

  const parsed = await readBoundedJson(request, 1024);
  if (!parsed.ok) return respond(request, { error: parsed.error }, { status: parsed.status });
  if (typeof parsed.value !== 'object' || parsed.value === null ||
      !('direction' in parsed.value) || !['undo', 'redo'].includes(String(parsed.value.direction))) {
    return respond(request, { error: 'Invalid history action' }, { status: 400 });
  }

  let adminClient;
  try {
    adminClient = createServiceRoleClient();
  } catch (error) {
    console.error('Moderation history is not configured:', error);
    return respond(request, { error: 'Moderation history is not configured' }, { status: 500 });
  }

  const { data, error } = await adminClient.rpc('admin_undo_redo_comment_report', {
    p_actor_user_id: user.id,
    p_direction: parsed.value.direction,
  });
  if (error) {
    if (error.code === 'P0002') return respond(request, { error: error.message }, { status: 404 });
    if (error.code === '40001') return respond(request, { error: error.message }, { status: 409 });
    console.error('Unable to change moderation history:', error.message);
    return respond(request, { error: 'Unable to change moderation history' }, { status: 500 });
  }
  return respond(request, data);
}
