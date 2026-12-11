import type { OfflineDatabase, OfflineTransaction } from './activity-store';

export interface CatalogueCategoryRecord {
  slug: string;
  name: string;
  description: string;
  orderIndex: number;
}

export interface CatalogueTopicRecord {
  id: string;
  slug: string;
  categorySlug: string;
  orderIndex: number;
  question: string;
  answer: string;
  explanation: string;
  catechismParagraphs: string[];
  catechismText: string;
  scriptureReference: string;
  scriptureText: string;
}

export type CatalogueChange =
  | { revision: string; kind: 'category'; key: string; value: CatalogueCategoryRecord }
  | { revision: string; kind: 'topic'; key: string; value: CatalogueTopicRecord | null };

export interface CatalogueChangePage {
  changes: CatalogueChange[];
  hasMore: boolean;
  resetRequired: boolean;
}

export interface CatalogueRefreshTransport {
  head(signal?: AbortSignal): Promise<string>;
  counts(signal?: AbortSignal): Promise<{ revision: string; categories: number; topics: number }>;
  categories(after: string | null, signal?: AbortSignal): Promise<CatalogueCategoryRecord[]>;
  topics(after: string | null, signal?: AbortSignal): Promise<CatalogueTopicRecord[]>;
  changes(after: string, through: string, signal?: AbortSignal): Promise<CatalogueChangePage>;
}

const pageSize = 100;

function validRevision(value: string): boolean {
  return typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value);
}

function validKey(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length > 0 && value.length <= 256 && value.trim() === value
  );
}

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 4 * 1024 * 1024;
}

function checkCategory(row: CatalogueCategoryRecord): void {
  if (
    !row ||
    !validKey(row.slug) ||
    !validKey(row.name) ||
    !validText(row.description) ||
    !Number.isSafeInteger(row.orderIndex)
  )
    throw new Error('Invalid category in catalogue update.');
}

function checkTopic(row: CatalogueTopicRecord): void {
  if (
    !row ||
    !validKey(row.id) ||
    !validKey(row.slug) ||
    !validKey(row.categorySlug) ||
    !Number.isSafeInteger(row.orderIndex) ||
    ![
      row.question,
      row.answer,
      row.explanation,
      row.catechismText,
      row.scriptureReference,
      row.scriptureText,
    ].every(validText) ||
    !Array.isArray(row.catechismParagraphs) ||
    !row.catechismParagraphs.every(validText)
  )
    throw new Error('Invalid topic in catalogue update.');
}

/**
 * Maintains a validated local catalogue snapshot using revisioned server data.
 *
 * AQA-style pseudocode:
 * read the server revision and the last committed local revision
 * IF unchanged: stop without writing
 * IF a valid contiguous change log exists: stage the delta pages
 * ELSE: stage a complete category/topic snapshot
 * validate every page, row count, cursor and final server revision
 * BEGIN one local transaction
 *   verify this refresh still owns the staging record
 *   verify every topic references a published category
 *   apply the staged rows and update metadata/revision together
 * COMMIT
 *
 * Staging prevents partial network responses from replacing a usable catalogue.
 * The final transaction makes data and revision advance atomically. The refresh
 * promise is shared so concurrent callers do not start competing snapshots.
 */
export class CatalogueRefresh {
  private running: Promise<boolean> | null = null;

  constructor(
    private readonly database: OfflineDatabase,
    private readonly transport: CatalogueRefreshTransport
  ) {}

  async initialize(): Promise<void> {
    await this.database.transaction(async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS catalogue_sync_state (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        revision TEXT NOT NULL
      )`);
      await db.execute(`CREATE TABLE IF NOT EXISTS catalogue_sync_staging (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        snapshot_id TEXT NOT NULL
      )`);
      await db.execute(`CREATE TABLE IF NOT EXISTS catalogue_staged_categories (
        slug TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        order_index INTEGER NOT NULL
      )`);
      await db.execute(`CREATE TABLE IF NOT EXISTS catalogue_staged_topics (
        id TEXT PRIMARY KEY NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        category_slug TEXT NOT NULL,
        order_index INTEGER NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        explanation TEXT NOT NULL,
        catechism_paragraphs TEXT NOT NULL,
        catechism_text TEXT NOT NULL,
        scripture_reference TEXT NOT NULL,
        scripture_text TEXT NOT NULL
      )`);
      await db.execute(`CREATE TABLE IF NOT EXISTS catalogue_delta_topics (
        id TEXT PRIMARY KEY NOT NULL,
        slug TEXT,
        category_slug TEXT,
        order_index INTEGER,
        question TEXT,
        answer TEXT,
        explanation TEXT,
        catechism_paragraphs TEXT,
        catechism_text TEXT,
        scripture_reference TEXT,
        scripture_text TEXT,
        deleted INTEGER NOT NULL CHECK (deleted IN (0, 1))
      )`);
    });
  }

  refresh(signal?: AbortSignal): Promise<boolean> {
    if (this.running) return this.running;
    const operation = this.refreshSnapshot(signal);
    this.running = operation;
    const clear = () => {
      if (this.running === operation) this.running = null;
    };
    void operation.then(clear, clear);
    return operation;
  }

  private async refreshSnapshot(signal?: AbortSignal): Promise<boolean> {
    signal?.throwIfAborted();
    const revision = await this.transport.head(signal);
    if (!validRevision(revision)) throw new Error('Invalid catalogue revision.');
    const saved = await this.database.transaction(async (db) => {
      const rows = await db.query('SELECT revision FROM catalogue_sync_state WHERE singleton = 1');
      if (rows.length > 1 || (rows.length && !validRevision(String(rows[0].revision)))) {
        throw new Error('Invalid saved catalogue revision.');
      }
      return rows.length ? String(rows[0].revision) : null;
    });
    if (saved === revision) return false;
    if (saved !== null && BigInt(revision) < BigInt(saved)) {
      throw new Error('The catalogue revision went backwards.');
    }

    const counts = await this.transport.counts(signal);
    if (
      !counts ||
      counts.revision !== revision ||
      !Number.isSafeInteger(counts.categories) ||
      counts.categories < 0 ||
      !Number.isSafeInteger(counts.topics) ||
      counts.topics < 0
    ) {
      throw new Error('Invalid or changed catalogue counts.');
    }

    if (saved !== null) {
      const [categorySetMatches, localCounts] = await Promise.all([
        this.publishedCategoriesMatch(counts.categories, signal),
        this.database.transaction(async (db) =>
          db.query('SELECT category_count, topic_count FROM catalogue_metadata WHERE singleton = 1')
        ),
      ]);
      if (
        !categorySetMatches ||
        localCounts.length !== 1 ||
        localCounts[0].category_count !== counts.categories ||
        localCounts[0].topic_count !== counts.topics
      ) {
        // The incremental feed has no category tombstone. Compare the complete
        // published category set and counts so deleted/unpublished categories
        // cannot remain visible indefinitely in an otherwise valid delta cache.
        return this.refreshFullSnapshot(revision, signal, counts);
      }
      const updated = await this.refreshChanges(saved, revision, signal);
      if (updated) return true;
    }
    return this.refreshFullSnapshot(revision, signal, counts);
  }

  private async publishedCategoriesMatch(
    expectedCount: number,
    signal?: AbortSignal
  ): Promise<boolean> {
    const localRows = await this.database.transaction((db) =>
      db.query(
        'SELECT slug, name, description, order_index FROM categories ORDER BY slug'
      )
    );
    const local = localRows.map((row) => ({
      slug: row.slug,
      name: row.name,
      description: row.description,
      orderIndex: row.order_index,
    }));
    const remote: CatalogueCategoryRecord[] = [];
    let cursor: string | null = null;
    for (;;) {
      signal?.throwIfAborted();
      const page = await this.transport.categories(cursor, signal);
      if (!Array.isArray(page) || page.length > pageSize) {
        throw new Error('Invalid category page while checking the published catalogue.');
      }
      page.forEach(checkCategory);
      remote.push(...page);
      if (remote.length > expectedCount) return false;
      if (page.length < pageSize) break;
      cursor = page[page.length - 1].slug;
    }
    if (remote.length !== expectedCount || local.length !== expectedCount) return false;
    return JSON.stringify(remote) === JSON.stringify(local);
  }

  private async refreshFullSnapshot(
    revision: string,
    signal?: AbortSignal,
    knownCounts?: { revision: string; categories: number; topics: number }
  ): Promise<boolean> {
    const counts = knownCounts ?? await this.transport.counts(signal);
    if (
      !counts ||
      counts.revision !== revision ||
      !Number.isSafeInteger(counts.categories) ||
      counts.categories < 0 ||
      !Number.isSafeInteger(counts.topics) ||
      counts.topics < 0
    )
      throw new Error('Invalid or changed catalogue counts.');

    const snapshotId = crypto.randomUUID();
    await this.database.transaction(async (db) => {
      await db.execute('DELETE FROM catalogue_staged_topics');
      await db.execute('DELETE FROM catalogue_staged_categories');
      await db.execute('DELETE FROM catalogue_delta_topics');
      await db.execute('INSERT OR REPLACE INTO catalogue_sync_staging VALUES (1, ?)', [snapshotId]);
    });

    await this.loadPages(snapshotId, 'category', counts.categories, signal);
    await this.loadPages(snapshotId, 'topic', counts.topics, signal);
    signal?.throwIfAborted();
    const finalRevision = await this.transport.head(signal);
    if (!validRevision(finalRevision) || finalRevision !== revision) {
      throw new Error('The catalogue changed during its update. It will be retried.');
    }
    signal?.throwIfAborted();
    await this.database.transaction(async (db) => {
      await this.assertSnapshot(db, snapshotId);
      const invalid = await db.query(`
        SELECT 1 FROM catalogue_staged_topics t
        LEFT JOIN catalogue_staged_categories c ON c.slug = t.category_slug
        WHERE c.slug IS NULL LIMIT 1
      `);
      if (invalid.length) throw new Error('A catalogue topic has no published category.');
      const metadata = await db.query(
        'SELECT singleton FROM catalogue_metadata WHERE singleton = 1'
      );
      if (metadata.length !== 1) throw new Error('Offline catalogue metadata is missing.');
      await db.execute('DELETE FROM topics');
      await db.execute('DELETE FROM categories');
      await db.execute(`INSERT INTO categories (slug, name, description, order_index)
        SELECT slug, name, description, order_index FROM catalogue_staged_categories`);
      await db.execute(`INSERT INTO topics (
        id, slug, category_slug, order_index, question, answer, explanation,
        catechism_paragraphs, catechism_text, scripture_reference, scripture_text
      ) SELECT id, slug, category_slug, order_index, question, answer, explanation,
        catechism_paragraphs, catechism_text, scripture_reference, scripture_text
        FROM catalogue_staged_topics`);
      await db.execute(`UPDATE catalogue_metadata SET
        category_count = (SELECT COUNT(*) FROM catalogue_staged_categories),
        topic_count = (SELECT COUNT(*) FROM catalogue_staged_topics)
        WHERE singleton = 1`);
      await db.execute('INSERT OR REPLACE INTO catalogue_sync_state VALUES (1, ?)', [revision]);
      await db.execute('DELETE FROM catalogue_staged_topics');
      await db.execute('DELETE FROM catalogue_staged_categories');
      await db.execute(
        'DELETE FROM catalogue_sync_staging WHERE singleton = 1 AND snapshot_id = ?',
        [snapshotId]
      );
    });
    return true;
  }

  private async refreshChanges(
    saved: string,
    through: string,
    signal?: AbortSignal
  ): Promise<boolean> {
    const snapshotId = crypto.randomUUID();
    await this.database.transaction(async (db) => {
      await db.execute('DELETE FROM catalogue_staged_categories');
      await db.execute('DELETE FROM catalogue_delta_topics');
      await db.execute('INSERT OR REPLACE INTO catalogue_sync_staging VALUES (1, ?)', [snapshotId]);
    });

    let cursor = BigInt(saved);
    const barrier = BigInt(through);
    for (let pageNumber = 0; cursor < barrier && pageNumber < 100; pageNumber++) {
      signal?.throwIfAborted();
      const page = await this.transport.changes(cursor.toString(), through, signal);
      signal?.throwIfAborted();
      if (
        !page ||
        !Array.isArray(page.changes) ||
        page.changes.length > pageSize ||
        typeof page.hasMore !== 'boolean' ||
        typeof page.resetRequired !== 'boolean' ||
        (page.resetRequired && (page.hasMore || page.changes.length !== 0))
      )
        throw new Error('Invalid catalogue changes page.');
      if (page.resetRequired) return false;
      if (!page.changes.length) throw new Error('The catalogue changes are incomplete.');
      for (const change of page.changes) {
        if (
          !change ||
          !validRevision(change.revision) ||
          BigInt(change.revision) !== cursor + BigInt(1)
        ) {
          throw new Error('The catalogue changes are out of order or incomplete.');
        }
        cursor += BigInt(1);
        if (cursor > barrier || !validKey(change.key)) throw new Error('Invalid catalogue change.');
        if (change.kind === 'category') {
          checkCategory(change.value);
          if (change.value.slug !== change.key) throw new Error('Invalid category change key.');
        } else if (change.kind === 'topic') {
          if (change.value !== null) {
            checkTopic(change.value);
            if (change.value.id !== change.key) throw new Error('Invalid topic change key.');
          }
        } else {
          throw new Error('Invalid catalogue change kind.');
        }
      }
      if (page.hasMore !== cursor < barrier) throw new Error('Invalid catalogue changes cursor.');
      await this.database.transaction(async (db) => {
        await this.assertSnapshot(db, snapshotId);
        for (const change of page.changes) {
          if (change.kind === 'category') {
            const value = change.value;
            await db.execute(
              `INSERT INTO catalogue_staged_categories VALUES (?, ?, ?, ?)
               ON CONFLICT(slug) DO UPDATE SET name = excluded.name,
               description = excluded.description, order_index = excluded.order_index`,
              [value.slug, value.name, value.description, value.orderIndex]
            );
          } else {
            const value = change.value;
            await db.execute(
              `INSERT OR REPLACE INTO catalogue_delta_topics
               (id, slug, category_slug, order_index, question, answer, explanation,
                catechism_paragraphs, catechism_text, scripture_reference, scripture_text, deleted)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                change.key,
                value?.slug ?? null,
                value?.categorySlug ?? null,
                value?.orderIndex ?? null,
                value?.question ?? null,
                value?.answer ?? null,
                value?.explanation ?? null,
                value ? JSON.stringify(value.catechismParagraphs) : null,
                value?.catechismText ?? null,
                value?.scriptureReference ?? null,
                value?.scriptureText ?? null,
                value ? 0 : 1,
              ]
            );
          }
        }
      });
    }
    if (cursor < barrier) return false;
    const finalRevision = await this.transport.head(signal);
    if (finalRevision !== through) {
      throw new Error('The catalogue changed during its update. It will be retried.');
    }
    signal?.throwIfAborted();
    await this.database.transaction(async (db) => {
      await this.assertSnapshot(db, snapshotId);
      const current = await db.query(
        'SELECT revision FROM catalogue_sync_state WHERE singleton = 1'
      );
      if (current.length !== 1 || current[0].revision !== saved) {
        throw new Error('The catalogue update was superseded.');
      }
      const metadata = await db.query(
        'SELECT singleton FROM catalogue_metadata WHERE singleton = 1'
      );
      if (metadata.length !== 1) throw new Error('Offline catalogue metadata is missing.');
      await db.execute(`INSERT INTO categories (slug, name, description, order_index)
        SELECT slug, name, description, order_index FROM catalogue_staged_categories WHERE true
        ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description,
          order_index = excluded.order_index`);
      const invalid = await db.query(`
        SELECT 1 FROM catalogue_delta_topics t
        LEFT JOIN categories c ON c.slug = t.category_slug
        WHERE t.deleted = 0 AND c.slug IS NULL LIMIT 1
      `);
      if (invalid.length) throw new Error('A catalogue topic has no published category.');
      await db.execute('DELETE FROM topics WHERE id IN (SELECT id FROM catalogue_delta_topics)');
      await db.execute(`INSERT INTO topics (
        id, slug, category_slug, order_index, question, answer, explanation,
        catechism_paragraphs, catechism_text, scripture_reference, scripture_text
      ) SELECT id, slug, category_slug, order_index, question, answer, explanation,
        catechism_paragraphs, catechism_text, scripture_reference, scripture_text
        FROM catalogue_delta_topics WHERE deleted = 0`);
      await db.execute(`UPDATE catalogue_metadata SET
        category_count = (SELECT COUNT(*) FROM categories),
        topic_count = (SELECT COUNT(*) FROM topics) WHERE singleton = 1`);
      await db.execute('UPDATE catalogue_sync_state SET revision = ? WHERE singleton = 1', [
        through,
      ]);
      await db.execute('DELETE FROM catalogue_staged_categories');
      await db.execute('DELETE FROM catalogue_delta_topics');
      await db.execute(
        'DELETE FROM catalogue_sync_staging WHERE singleton = 1 AND snapshot_id = ?',
        [snapshotId]
      );
    });
    return true;
  }

  private async assertSnapshot(db: OfflineTransaction, snapshotId: string): Promise<void> {
    const rows = await db.query(
      'SELECT snapshot_id FROM catalogue_sync_staging WHERE singleton = 1'
    );
    if (rows.length !== 1 || rows[0].snapshot_id !== snapshotId) {
      throw new Error('The catalogue update was superseded.');
    }
  }

  private async loadPages(
    snapshotId: string,
    type: 'category' | 'topic',
    expected: number,
    signal?: AbortSignal
  ) {
    let cursor: string | null = null;
    let received = 0;
    const seen = new Set<string>();
    for (;;) {
      signal?.throwIfAborted();
      if (type === 'category') {
        const rows = await this.transport.categories(cursor, signal);
        if (!Array.isArray(rows) || rows.length > pageSize)
          throw new Error('Invalid category page.');
        rows.forEach(checkCategory);
        signal?.throwIfAborted();
        await this.database.transaction(async (db) => {
          await this.assertSnapshot(db, snapshotId);
          for (let i = 0; i < rows.length; i += 50) {
            const batch = rows.slice(i, i + 50);
            await db.execute(
              `INSERT INTO catalogue_staged_categories VALUES ${batch.map(() => '(?, ?, ?, ?)').join(', ')}`,
              batch.flatMap((row) => [row.slug, row.name, row.description, row.orderIndex])
            );
          }
        });
        received += rows.length;
        if (received > expected) throw new Error('The category count changed during the update.');
        if (!rows.length) {
          if (received !== expected) throw new Error('The category update is incomplete.');
          return;
        }
        cursor = rows[rows.length - 1].slug;
      } else {
        const rows = await this.transport.topics(cursor, signal);
        if (!Array.isArray(rows) || rows.length > pageSize) throw new Error('Invalid topic page.');
        rows.forEach(checkTopic);
        signal?.throwIfAborted();
        await this.database.transaction(async (db) => {
          await this.assertSnapshot(db, snapshotId);
          for (let i = 0; i < rows.length; i += 50) {
            const batch = rows.slice(i, i + 50);
            await db.execute(
              `INSERT INTO catalogue_staged_topics VALUES ${batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
              batch.flatMap((row) => [
                row.id,
                row.slug,
                row.categorySlug,
                row.orderIndex,
                row.question,
                row.answer,
                row.explanation,
                JSON.stringify(row.catechismParagraphs),
                row.catechismText,
                row.scriptureReference,
                row.scriptureText,
              ])
            );
          }
        });
        received += rows.length;
        if (received > expected) throw new Error('The topic count changed during the update.');
        if (!rows.length) {
          if (received !== expected) throw new Error('The topic update is incomplete.');
          return;
        }
        cursor = rows[rows.length - 1].id;
      }
      if (!cursor || seen.has(cursor)) throw new Error('The catalogue page cursor was repeated.');
      seen.add(cursor);
    }
  }
}
