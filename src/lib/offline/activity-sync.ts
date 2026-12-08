import type { OfflineActivityStore, PendingActivity, ServerActivity } from './activity-store';

export interface ActivityReceipt {
  status?: 'applied';
  operationId: string;
  userId: string;
  revision: string;
  value: boolean;
  completedAt: string | null;
}

export interface ActivityRejection {
  status: 'rejected';
  operationId: string;
  userId: string;
  reason: 'topic_unavailable';
}

export interface ActivityDeferred {
  status: 'deferred';
  operationId: string;
  userId: string;
  reason: 'rate_limited';
}

export type ActivityResult = ActivityReceipt | ActivityRejection | ActivityDeferred;
export type SendActivity = (
  operation: PendingActivity,
  signal?: AbortSignal
) => Promise<ActivityResult>;
export type SendActivityBatch = (
  operations: PendingActivity[],
  signal?: AbortSignal
) => Promise<ActivityResult[]>;

export interface ActivityPage {
  userId: string;
  changes: ServerActivity[];
  hasMore: boolean;
  resetRequired?: boolean;
}

export class ActivityResetRequired extends Error {
  constructor() {
    super('Account activity needs to be refreshed from the server.');
    this.name = 'ActivityResetRequired';
  }
}

export type FetchActivity = (
  userId: string,
  cursor: string,
  signal?: AbortSignal
) => Promise<ActivityPage>;

export interface ActivityPushResult {
  sent: number;
  deferred: boolean;
}

/**
 * Coordinates the durable offline activity outbox and account activity inbox.
 *
 * AQA-style pseudocode - PUSH:
 * REQUIRE the account store is bootstrapped and no sync is already running
 * WHILE the operation limit has not been reached:
 *   read the next ordered operations (up to 100 when batching is supported)
 *   batch only contiguous device sequence numbers; otherwise send the first
 *   operation alone so its acknowledgement can advance before the next batch
 *   validate every receipt against operation ID and account ID
 *   acknowledge applied operations; reject unavailable topics permanently
 *   stop without acknowledging a rate-limited operation
 * RETURN the number sent and whether the queue was deferred
 *
 * AQA-style pseudocode - PULL:
 * REQUIRE the account store is bootstrapped and no sync is already running
 * REPEAT up to the page limit:
 *   read the saved account cursor and request the next page
 *   validate account ownership and page structure
 *   apply the page transactionally to the local store
 *   stop when the server reports no further page
 *
 * Both directions share one in-flight guard so push and pull cannot interleave.
 * Server operation IDs make retries idempotent; local acknowledgements are
 * written only after a matching server receipt has been validated.
 */
export class OfflineActivitySync {
  private running: Promise<number | ActivityPushResult> | null = null;

  constructor(
    private readonly store: OfflineActivityStore,
    private readonly send: SendActivity,
    private readonly sendBatch?: SendActivityBatch
  ) {}

  async push(
    userId: string,
    limit = 100,
    signal?: AbortSignal
  ): Promise<ActivityPushResult> {
    if (!userId || userId.trim() !== userId) throw new Error('Invalid user ID.');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
      throw new Error('Invalid offline sync limit.');
    }
    if (this.running) throw new Error('Offline activity sync is already running.');

    const operation = this.pushBatch(userId, limit, signal);
    this.running = operation;
    try {
      return await operation;
    } finally {
      this.running = null;
    }
  }

  async pull(
    userId: string,
    fetch: FetchActivity,
    pageLimit = 10,
    signal?: AbortSignal
  ): Promise<number> {
    if (!userId || userId.trim() !== userId) throw new Error('Invalid user ID.');
    if (!Number.isSafeInteger(pageLimit) || pageLimit < 1 || pageLimit > 1000) {
      throw new Error('Invalid offline sync page limit.');
    }
    if (this.running) throw new Error('Offline activity sync is already running.');

    const operation = this.pullPages(userId, fetch, pageLimit, signal);
    this.running = operation;
    try {
      return await operation;
    } finally {
      this.running = null;
    }
  }

  private async pushBatch(
    userId: string,
    limit: number,
    signal?: AbortSignal
  ): Promise<ActivityPushResult> {
    if (!(await this.store.isBootstrapped(userId))) {
      throw new Error('Offline activity must be initialized before syncing.');
    }
    let sent = 0;
    while (sent < limit) {
      signal?.throwIfAborted();
      const operations = await this.store.nextOperations(
        userId,
        this.sendBatch ? Math.min(100, limit - sent) : 1
      );
      if (!operations.length) break;
      signal?.throwIfAborted();
      // The device sequence is global to the local database, while server
      // acknowledgements are account-scoped. A different account can therefore
      // leave gaps between this account's queued sequence numbers. The batch
      // RPC requires a contiguous range and a fixed acknowledgement cursor, so
      // send one operation first when a gap exists; the next read will carry the
      // advanced acknowledgement and can safely batch the remaining range.
      const canBatch = Boolean(
        this.sendBatch &&
        operations.length > 1 &&
        operations.every((item, index) =>
          index === 0 ||
          BigInt(item.sequence) === BigInt(operations[index - 1].sequence) + BigInt(1)
        )
      );
      const receipts = canBatch
        ? await this.sendBatch!(operations, signal)
        : [await this.send(operations[0], signal)];
      signal?.throwIfAborted();
      if (!Array.isArray(receipts) || receipts.length < 1 || receipts.length > operations.length) {
        throw new Error('The server returned an invalid offline activity batch.');
      }
      for (let index = 0; index < receipts.length; index++) {
        const operation = operations[index];
        const receipt = receipts[index];
        if (
          !receipt ||
          receipt.operationId !== operation.operationId ||
          receipt.userId !== userId
        ) {
          throw new Error('The server returned a mismatched offline activity receipt.');
        }
        if (receipt.status === 'deferred') {
          if (receipt.reason !== 'rate_limited' || index !== receipts.length - 1) {
            throw new Error('The server returned an invalid deferred activity receipt.');
          }
          return { sent, deferred: true };
        }
        if (receipt.status === 'rejected') {
          if (receipt.reason !== 'topic_unavailable' || !operation.value) {
            throw new Error('The server returned an invalid offline activity rejection.');
          }
          await this.store.rejectUnavailableTopic(userId, operation.operationId);
        } else {
          if (receipt.status !== undefined && receipt.status !== 'applied') {
            throw new Error('The server returned an invalid offline activity receipt status.');
          }
          if (
            typeof receipt.value !== 'boolean' ||
            receipt.value !== operation.value
          ) {
            throw new Error('The server returned an invalid offline activity receipt.');
          }
          await this.store.acknowledge(
            userId,
            operation.operationId,
            receipt.revision,
            receipt.value,
            receipt.completedAt
          );
        }
        sent += 1;
      }
      if (receipts.length < operations.length) {
        throw new Error('The server returned an incomplete offline activity batch.');
      }
    }
    return { sent, deferred: false };
  }

  private async pullPages(
    userId: string,
    fetch: FetchActivity,
    pageLimit: number,
    signal?: AbortSignal
  ): Promise<number> {
    if (!(await this.store.isBootstrapped(userId))) {
      throw new Error('Offline activity must be initialized before syncing.');
    }
    let received = 0;
    for (let pageNumber = 0; pageNumber < pageLimit; pageNumber++) {
      signal?.throwIfAborted();
      const cursor = await this.store.cursor(userId);
      signal?.throwIfAborted();
      const page = await fetch(userId, cursor, signal);
      signal?.throwIfAborted();
      if (
        !page ||
        page.userId !== userId ||
        !Array.isArray(page.changes) ||
        page.changes.length > 500 ||
        typeof page.hasMore !== 'boolean' ||
        (page.resetRequired !== undefined && typeof page.resetRequired !== 'boolean') ||
        (page.resetRequired === true && (page.hasMore || page.changes.length !== 0)) ||
        (page.hasMore && page.changes.length === 0)
      ) {
        throw new Error('The server returned an invalid offline activity page.');
      }
      if (page.resetRequired) throw new ActivityResetRequired();
      await this.store.applyChanges(userId, page.changes);
      received += page.changes.length;
      if (!page.hasMore) break;
    }
    return received;
  }
}
