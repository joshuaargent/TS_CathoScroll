import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../src/components/topic/TopicFeedCore.tsx', import.meta.url), 'utf8');

test('reverse feed navigation cancels a pending auto-advance after pagination', () => {
  const start = source.indexOf("const navigateFeedEntry = async (direction: 'next' | 'previous') => {");
  const end = source.indexOf('\n  const nextTopic =', start);
  assert.ok(start >= 0 && end > start, 'feed navigation handler must exist');
  const handler = source.slice(start, end);
  assert.match(handler, /if \(direction === 'previous'\) pendingAdvanceAfterPageRef\.current = false;/);
});
