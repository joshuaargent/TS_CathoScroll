import { NextResponse } from 'next/server';
import { checkApiRateLimit, rateLimitResponseHeaders } from '@/lib/security/api-rate-limit';
import { createServiceRoleClient, getAuthenticatedUserFromRequest, isSameOriginOrNativeRequest, nativeApiCorsHeaders } from '@/lib/supabase/admin';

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

  let auth: Awaited<ReturnType<typeof getAuthenticatedUserFromRequest>>;
  try {
    auth = await getAuthenticatedUserFromRequest(request);
  } catch (error) {
    console.error('Unable to verify native sponsor access:', error);
    return respond(request, { error: 'Unable to verify sponsor access' }, 500);
  }
  if (!auth.user) return respond(request, { error: 'Authentication required' }, 401);

  const user = auth.user;
  const rateLimit = await checkApiRateLimit({
    scope: 'sponsor:portal:read',
    identifier: user.id,
    limit: 30,
    windowSeconds: 60,
  });
  if (!rateLimit.allowed) {
    return respond(
      request,
      { error: rateLimit.unavailable ? 'Sponsor portal is temporarily unavailable' : 'Too many sponsor portal requests. Please wait.' },
      rateLimit.unavailable ? 503 : 429,
      rateLimitResponseHeaders(rateLimit.retryAfterSeconds)
    );
  }

  let adminClient;
  try {
    adminClient = createServiceRoleClient();
  } catch (error) {
    console.error('Native sponsor portal is not configured:', error);
    return respond(request, { error: 'Sponsor portal is not configured' }, 500);
  }

  const { data: membershipRows, error: membershipError } = await adminClient
    .from('sponsor_memberships')
    .select('sponsor_id,role,status')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  if (membershipError) {
    console.error('Unable to load native sponsor memberships:', membershipError.message);
    return respond(request, { error: 'Unable to load sponsor portal' }, 500);
  }

  const sponsorIds = [...new Set((membershipRows ?? []).map((membership) => membership.sponsor_id))];
  const [{ data: sponsorRows, error: sponsorsError }, { data: campaignRows, error: campaignsError }] = sponsorIds.length
    ? await Promise.all([
        adminClient
          .from('sponsors')
          .select('id,sponsor_name,status,payment_status,agreed_amount_minor,currency')
          .in('id', sponsorIds),
        adminClient
          .from('sponsor_campaigns')
          .select('id,sponsor_id,campaign_name,headline,body,image_url,destination_url,cta_label,starts_on,ends_on,target_category_slugs,target_topic_ids,status,created_at')
          .in('sponsor_id', sponsorIds)
          .order('created_at', { ascending: false })
          .limit(200),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  if (sponsorsError || campaignsError) {
    console.error('Unable to load native sponsor portal data:', sponsorsError?.message ?? campaignsError?.message);
    return respond(request, { error: 'Unable to load sponsor portal data' }, 500);
  }

  const roleBySponsor = new Map((membershipRows ?? []).map((membership) => [membership.sponsor_id, membership.role]));
  const organizations = (sponsorRows ?? []).map((sponsor) => ({ ...sponsor, role: roleBySponsor.get(sponsor.id) }));
  const campaigns = campaignRows ?? [];

  const [analyticsResults, financialResults] = await Promise.all([
    Promise.all(organizations.map((organization) =>
      adminClient.rpc('get_sponsor_campaign_analytics', {
        p_actor_user_id: user.id,
        p_sponsor_id: organization.id,
      })
    )),
    Promise.all(organizations.map((organization) =>
      adminClient.rpc('get_sponsor_financials', {
        p_actor_user_id: user.id,
        p_sponsor_id: organization.id,
      })
    )),
  ]);

  const analyticsError = analyticsResults.find((result) => result.error)?.error;
  if (analyticsError) {
    console.error('Unable to load native sponsor campaign analytics:', analyticsError.message);
    return respond(request, { error: 'Unable to load sponsor campaign analytics' }, 500);
  }

  const financialError = financialResults.find((result) => result.error)?.error;
  if (financialError) {
    console.error('Unable to load native sponsor financial summary:', financialError.message);
    return respond(request, { error: 'Unable to load sponsor financial records' }, 500);
  }

  const analyticsEntries = organizations.map((organization, index) => [
    organization.id,
    analyticsResults[index].data ?? { from: '', to: '', campaigns: [] },
  ] as const);
  const financialEntries = organizations.map((organization, index) => [
    organization.id,
    financialResults[index].data ?? { invoices: [], transactions: [] },
  ] as const);

  return respond(request, {
    organizations,
    campaigns,
    analyticsBySponsor: Object.fromEntries(analyticsEntries),
    financialsBySponsor: Object.fromEntries(financialEntries),
  });
}
