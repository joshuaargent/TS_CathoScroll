import { Skeleton } from '@/components/ui/Skeleton';
import { FeedProgress } from './FeedProgress';

/**
 * Loading state for the home feed.
 *
 * Keep this structure in lockstep with FeedRenderer and BaseFeedCard:
 * the progress track occupies the same top row, while the card uses the
 * same horizontal padding, header row and vertically centred content area.
 * The initial 20% fill matches FeedProgress's initial 0-of-5 state.
 */
export function FeedLoadingSkeleton() {
  return (
    <div
      className="flex h-full w-full flex-col"
      role="status"
      aria-busy="true"
      aria-label="Loading your feed"
    >
      <div className="shrink-0 px-6 pt-4">
        <FeedProgress current={0} total={5} />
      </div>
      <div className="relative min-h-0 flex-1">
        <div className="flex h-full w-full flex-col px-6 pt-3 pb-6 md:px-8 md:pt-4 md:pb-8">
          <div className="flex shrink-0 items-center justify-between">
            <span className="text-text-muted text-xs tracking-wider uppercase">Question</span>
            <div className="flex items-center gap-2" aria-hidden="true">
              <Skeleton className="h-11 w-16 rounded-full" />
              <Skeleton className="h-11 w-16 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-11 w-11 rounded-full" />
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <div className="mx-auto w-full max-w-2xl space-y-5 text-center" aria-hidden="true">
              <Skeleton className="mx-auto h-12 w-4/5 md:h-16" />
              <Skeleton className="mx-auto h-12 w-3/5 md:h-16" />
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">Loading your feed…</span>
    </div>
  );
}
