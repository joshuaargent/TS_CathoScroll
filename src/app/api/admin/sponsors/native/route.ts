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
  headers.set('Cache-Control', 'private, no-store');
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return NextResponse.json(body, { status, headers });
}

export function OPTIONS(request: Request) {
  const headers = nativeApiCorsHeaders(request);
  if (!headers.has('Access-Control-Allow-Origin')) return new NextResponse(null, { status: 403 });
  headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  headers.set('Cache-Control', 'no-store');
  return new NextResponse(null, { status: 204, headers });
}

export async function GET(request: Request) {
  if (!isSameOriginOrNativeRequest(request)) return respond(request, { error: 'Forbidden' }, 403);

  let session: Awaited<ReturnType<typeof getAdminSessionFromRequest>>;
  try {
    session = await getAdminSessionFromRequest(request);
  } catch (cause) {
    console.error('Unable to verify native sponsor administration access:', cause);
    return respond(request, { error: 'Unable to verify administrator access.' }, 500);
  }
  const { user, isAdmin, error: roleError } = session;
  if (!user) return respond(request, { error: 'Authentication required.' }, 401);
  if (roleError) return respond(request, { error: 'Unable to verify administrator access.' }, 500);
  if (!isAdmin) return respond(request, { error: 'Forbidden' }, 403);

  const limit = await checkApiRateLimit({
    scope: 'admin:sponsors:native:read',
    identifier: user.id,
    limit: 30,
    windowSeconds: 60,
  });
  if (!limit.allowed) {
    return respond(
      request,
      { error: limit.unavailable ? 'Sponsor management is temporarily unavailable.' : 'Too many sponsor management requests. Please wait.' },
      limit.unavailable ? 503 : 429,
      rateLimitResponseHeaders(limit.retryAfterSeconds)
    );
  }

  try {
    const client = createServiceRoleClient();
    const analyticsTo = new Date().toISOString().slice(0, 10);
    const analyticsFromDate = new Date(`${analyticsTo}T00:00:00.000Z`);
    analyticsFromDate.setUTCDate(analyticsFromDate.getUTCDate() - 29);
    const analyticsFrom = analyticsFromDate.toISOString().slice(0, 10);

    const [
      sponsorResult,
      membershipResult,
      campaignResult,
      campaignAnalyticsResult,
    ] = await Promise.all([
      client.from('sponsors')
        .select('id,sponsor_name,contact_email,website_url,description,starts_on,ends_on,status,agreed_amount_minor,currency,payment_status,payment_received_at,payment_reference,admin_notes,created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      client.from('sponsor_memberships')
        .select('id,sponsor_id,user_id,role,status')
        .order('created_at', { ascending: true })
        .limit(500),
      client.from('sponsor_campaigns')
        .select('id,sponsor_id,campaign_name,headline,body,image_url,destination_url,cta_label,starts_on,ends_on,target_category_slugs,placement_weight,frequency_cap_per_user_24h,frequency_cap_per_user_total,daily_impression_cap,total_impression_cap,status,approved_at,created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      client.rpc('get_admin_sponsor_campaign_analytics', {
        p_actor_user_id: user.id,
        p_from: analyticsFrom,
        p_to: analyticsTo,
      }),
    ]);

    if (sponsorResult.error || membershipResult.error || campaignResult.error || campaignAnalyticsResult.error) {
      console.error(
        'Unable to load native sponsor administration:',
        sponsorResult.error?.message,
        membershipResult.error?.message,
        campaignResult.error?.message,
        campaignAnalyticsResult.error?.message
      );
      return respond(request, { error: 'Unable to load sponsor management.' }, 500);
    }

    const sponsorIds = (sponsorResult.data ?? []).map((sponsor) => sponsor.id);
    const memberUserIds = [...new Set((membershipResult.data ?? []).map((membership) => membership.user_id))];
    const [profileResult, ...financialResults] = await Promise.all([
      memberUserIds.length
        ? client.from('profiles').select('id,display_name,username').in('id', memberUserIds)
        : Promise.resolve({ data: [], error: null }),
      ...sponsorIds.map((sponsorId) => client.rpc('get_admin_sponsor_financials', {
        p_actor_user_id: user.id,
        p_sponsor_id: sponsorId,
      })),
    ]);

    if (profileResult.error) {
      console.error('Unable to load sponsor member profiles:', profileResult.error.message);
      return respond(request, { error: 'Unable to load sponsor account access.' }, 500);
    }

    const profilesById = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
    const memberships = (membershipResult.data ?? []).map((membership) => ({
      ...membership,
      display_name: profilesById.get(membership.user_id)?.display_name ?? null,
      username: profilesById.get(membership.user_id)?.username ?? null,
    }));

    const financialsBySponsor: Record<string, unknown> = {};
    for (let index = 0; index < sponsorIds.length; index += 1) {
      const result = financialResults[index];
      if (result.error) {
        console.error('Unable to load sponsor financial records:', result.error.message);
        return respond(request, { error: 'Unable to load sponsor financial records.' }, 500);
      }
      financialsBySponsor[sponsorIds[index]] = result.data ?? { invoices: [], transactions: [] };
    }

    const sponsorsById = new Map((sponsorResult.data ?? []).map((sponsor) => [sponsor.id, sponsor] as const));
    const campaigns = (campaignResult.data ?? []).map((campaign) => {
      const sponsor = sponsorsById.get(campaign.sponsor_id);
      return {
        ...campaign,
        sponsor_name: sponsor?.sponsor_name ?? 'Unknown sponsor',
        sponsor_status: sponsor?.status ?? 'draft',
        sponsor_payment_status: sponsor?.payment_status ?? 'pending',
      };
    });
    const analytics = (campaignAnalyticsResult.data as { campaigns?: Array<{ campaign_id: string; viewable_impressions: number; clicks: number; click_through_rate: number }> } | null)?.campaigns ?? [];

    return respond(request, {
      sponsors: sponsorResult.data ?? [],
      memberships,
      financialsBySponsor,
      campaigns,
      campaignAnalytics: analytics,
      analyticsFrom,
      analyticsTo,
    });
  } catch (cause) {
    console.error('Native sponsor administration failed:', cause);
    return respond(request, { error: 'Sponsor management is temporarily unavailable.' }, 503);
  }
}
