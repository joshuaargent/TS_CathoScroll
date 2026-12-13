import { NextResponse } from 'next/server';
import { checkApiRateLimit, rateLimitResponseHeaders } from '@/lib/security/api-rate-limit';
import {
  createServiceRoleClient,
  getAdminSessionFromRequest,
  isSameOriginOrNativeRequest,
  nativeApiCorsHeaders,
} from '@/lib/supabase/admin';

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
  try {
    session = await getAdminSessionFromRequest(request);
  } catch (error) {
    console.error('Unable to verify native audit access:', error);
    return respond(request, { error: 'Unable to verify audit access' }, 500);
  }

  const { user, isAdmin, error: roleError } = session;
  if (!user) return respond(request, { error: 'Authentication required' }, 401);
  if (roleError) return respond(request, { error: 'Unable to verify admin access' }, 500);
  if (!isAdmin) return respond(request, { error: 'Forbidden' }, 403);

  const rateLimit = await checkApiRateLimit({
    scope: 'admin:audit:read',
    identifier: user.id,
    limit: 60,
    windowSeconds: 60,
  });
  if (!rateLimit.allowed) {
    return respond(request, { error: rateLimit.unavailable ? 'Administrator services are temporarily unavailable' : 'Too many audit-log requests. Please wait.' },
      rateLimit.unavailable ? 503 : 429, rateLimitResponseHeaders(rateLimit.retryAfterSeconds));
  }

  const beforeValue = new URL(request.url).searchParams.get('before');
  const beforeId = beforeValue === null ? null : Number(beforeValue);
  if (beforeValue !== null && (!/^[1-9]\\d*$/.test(beforeValue) || !Number.isSafeInteger(beforeId))) {
    return respond(request, { error: 'Invalid audit cursor' }, 400);
  }

  let adminClient;
  try {
    adminClient = createServiceRoleClient();
  } catch (error) {
    console.error('Native audit data is not configured:', error);
    return respond(request, { error: 'Audit data is not configured' }, 500);
  }

  try {
    const { data: isOwner, error: ownerError } = await adminClient.rpc('is_cathoscroll_admin_owner', { p_user_id: user.id });
    if (ownerError) {
      console.error('Unable to verify native audit owner access:', ownerError.message);
      return respond(request, { error: 'Unable to verify audit access' }, 500);
    }
    if (isOwner !== true) return respond(request, { error: 'Forbidden' }, 403);

    const { data, error } = await adminClient.rpc('admin_get_action_audit', {
      p_actor_user_id: user.id,
      p_before_id: beforeId,
      p_limit: 50,
    });
    if (error) {
      console.error('Unable to load native administrator audit log:', error.message);
      return respond(request, { error: 'Unable to load audit log' }, 500);
    }

    const auditEntries = Array.isArray(data) ? data : [];
    return respond(request, {
      auditEntries,
      nextCursor: auditEntries.length === 50 ? auditEntries[auditEntries.length - 1]?.id ?? null : null,
    });
  } catch (error) {
    console.error('Unable to load native administrator audit log:', error);
    return respond(request, { error: 'Unable to load audit log' }, 500);
  }
}
