import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/recommendation-cursor.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { isRecommendationCursor } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

const validCursor = () => ({
  userId: 'b5f46a76-ef30-4f0d-9b5e-4d02e66f0d61',
  categories: [
    { slug: 'theology', weight: 1.5, served: 4, order: 12, id: 'topic-12' },
    { slug: 'philosophy', weight: 1, served: 0, order: null, id: null },
  ],
  last: 'theology',
  streak: 2,
  includeCompleted: false,
  personalizationModelVersion: 'activity-signals-v4',
});

test('accepts the structured cursor returned by the recommendation RPC', () => {
  assert.equal(isRecommendationCursor(validCursor()), true);
});

test('accepts an initial category keyset with paired null order and id values', () => {
  const cursor = validCursor();
  cursor.categories[0].order = null;
  cursor.categories[0].id = null;
  cursor.last = null;
  assert.equal(isRecommendationCursor(cursor), true);
});

test('rejects strings, arrays, malformed UUIDs and missing cursor fields', () => {
  assert.equal(isRecommendationCursor('not-a-cursor'), false);
  assert.equal(isRecommendationCursor([]), false);
  assert.equal(isRecommendationCursor({ ...validCursor(), userId: 'user-1' }), false);
  const missingField = validCursor();
  delete missingField.includeCompleted;
  assert.equal(isRecommendationCursor(missingField), false);
});

test('rejects duplicate categories and invalid keyset pairs', () => {
  const duplicate = validCursor();
  duplicate.categories.push({ ...duplicate.categories[0] });
  assert.equal(isRecommendationCursor(duplicate), false);

  const invalidPair = validCursor();
  invalidPair.categories[0].id = null;
  assert.equal(isRecommendationCursor(invalidPair), false);
});

test('rejects out-of-range scheduler values and oversized cursors', () => {
  assert.equal(isRecommendationCursor({
    ...validCursor(),
    streak: 3,
  }), false);
  assert.equal(isRecommendationCursor({
    ...validCursor(),
    categories: [{ slug: 'theology', weight: 0, served: 0, order: null, id: null }],
  }), false);
  assert.equal(isRecommendationCursor({
    ...validCursor(),
    categories: [{ slug: 'theology', weight: 1, served: 1_000_000_000, order: null, id: null }],
  }), false);
  assert.equal(isRecommendationCursor({
    ...validCursor(),
    personalizationModelVersion: 'x'.repeat(51),
  }), false);
  assert.equal(isRecommendationCursor({
    ...validCursor(),
    additionalUntrustedPayload: 'x'.repeat(64_000),
  }), false);
  assert.equal(isRecommendationCursor({
    ...validCursor(),
    categories: Array.from({ length: 201 }, (_, index) => ({
      slug: `category-${index}`,
      weight: 1,
      served: 0,
      order: null,
      id: null,
    })),
  }), false);
});

test('the client, API and server RPC agree on a structured recommendation cursor', async () => {
  const [client, route, server] = await Promise.all([
    readFile(new URL('../src/components/topic/TopicFeed.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/content/recommendations/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/recommendations-server.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /body:\s*JSON\.stringify\(\{\s*cursor\s*\}\)/);
  assert.match(route, /isRecommendationCursor\(cursorValue\)/);
  assert.match(route, /cursorValue\.userId\s*!==\s*user\.id/);
  assert.match(server, /feed_cursor:\s*cursor/);
});
