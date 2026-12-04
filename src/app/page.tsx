import { Suspense } from 'react';
import { TopicFeed } from '@/components/topic/TopicFeed';
import { FeedLoadingSkeleton } from '@/components/topic/FeedLoadingSkeleton';
import { getPublicGeneralTopicPage } from '@/lib/content';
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

async function HomeFeed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const { topics, nextCursor } = await getPublicGeneralTopicPage(null, 24);
    return (
      <div className="h-[calc(100vh-4rem)] overflow-hidden">
        <TopicFeed topics={topics} nextCursor={nextCursor} userId={null} generalRanked />
      </div>
    );
  }

  const { data: personalizationStatus, error: personalizationStatusError } =
    await supabase.rpc('get_my_personalization_status');
  const personalizationEnabled =
    !personalizationStatusError &&
    typeof personalizationStatus === 'object' &&
    personalizationStatus !== null &&
    'enabled' in personalizationStatus &&
    personalizationStatus.enabled === true;

  if (!personalizationEnabled) {
    const { topics, nextCursor } = await getPublicGeneralTopicPage(null, 24);
    return (
      <div className="h-[calc(100vh-4rem)] overflow-hidden">
        <TopicFeed
          topics={topics}
          nextCursor={nextCursor}
          userId={user.id}
          generalRanked
        />
      </div>
    );
  }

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
