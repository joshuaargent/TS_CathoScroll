import { Suspense } from 'react';
import { headers } from 'next/headers';
import { TopicFeed } from '@/components/topic/TopicFeed';
import { FeedLoadingSkeleton } from '@/components/topic/FeedLoadingSkeleton';
import { getPublicGeneralTopicPage } from '@/lib/content';
import { checkTrustedIpRateLimitHeaders } from '@/lib/security/api-rate-limit';
import { siteConfig } from '@/lib/constants';
import { getRecommendationPage } from '@/lib/recommendations-server';
import { createClient } from '@/lib/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: 'Catholic Teaching | CathoScroll',
  },
  description:
    'Explore clear, approachable guides to Catholic teaching, Scripture, prayer, and the Church.',
  alternates: {
    canonical: siteConfig.url,
  },
  openGraph: {
    type: 'website',
    title: 'Catholic Teaching',
    description:
      'Explore clear, approachable guides to Catholic teaching, Scripture, prayer, and the Church.',
    url: siteConfig.url,
    siteName: siteConfig.name,
    images: [
      {
        url: siteConfig.ogImage,
        width: 512,
        height: 512,
        alt: siteConfig.name,
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Catholic Teaching',
    description:
      'Explore clear, approachable guides to Catholic teaching, Scripture, prayer, and the Church.',
    images: [siteConfig.ogImage],
  },
};

async function renderGeneralFeed(userId: string | null) {
  // The server-rendered first page and the client pagination endpoint share
  // one trusted-IP counter so neither path can bypass the general-feed limit.
  const rateLimit = await checkTrustedIpRateLimitHeaders(
    await headers(),
    'general-feed:ip',
    120,
    60
  );

  if (rateLimit && !rateLimit.allowed) {
    const message = rateLimit.unavailable
      ? 'The feed is temporarily unavailable. Please try again shortly.'
      : `Too many feed requests. Please wait ${rateLimit.retryAfterSeconds} seconds and try again.`;
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center overflow-hidden px-6 text-center">
        <p className="max-w-sm text-sm text-text-secondary" role="status">
          {message}
        </p>
      </div>
    );
  }

  const { topics, nextCursor } = await getPublicGeneralTopicPage(null, 24);
  return (
    <div className="h-[calc(100vh-4rem)] overflow-hidden">
      <TopicFeed topics={topics} nextCursor={nextCursor} userId={userId} generalRanked />
    </div>
  );
}

async function HomeFeed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return renderGeneralFeed(null);

  const { data: personalizationStatus, error: personalizationStatusError } =
    await supabase.rpc('get_my_personalization_status');
  const personalizationEnabled =
    !personalizationStatusError &&
    typeof personalizationStatus === 'object' &&
    personalizationStatus !== null &&
    'enabled' in personalizationStatus &&
    personalizationStatus.enabled === true;

  if (!personalizationEnabled) return renderGeneralFeed(user.id);

  const { topics, nextCursor } = await getRecommendationPage(supabase);

  return (
    <div className="h-[calc(100vh-4rem)] overflow-hidden">
      <TopicFeed topics={topics} nextCursor={nextCursor} userId={user.id} personalized />
    </div>
  );
}

function HomeFeedLoading() {
  return (
    <div className="h-[calc(100vh-4rem)] overflow-hidden">
      <FeedLoadingSkeleton />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeFeedLoading />}>
      <HomeFeed />
    </Suspense>
  );
}
