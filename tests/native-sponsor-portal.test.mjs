import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const screen = await readFile(new URL('../native/sponsor-portal.tsx', import.meta.url), 'utf8');

test('sponsor portal clears stale load errors after a successful retry', () => {
  assert.match(screen, /setLoadError\(null\);\s*setData\(result\);/);
  assert.match(screen, /!loading && !error && data && !data\.organizations\.length/);
  assert.match(screen, /!loading && !error && organization/);
  assert.doesNotMatch(screen, /!loading && !loadError &&/);
});

test('sponsor portal retries the current request and keeps sensitive data out of browser caches', () => {
  assert.match(screen, /setAttempt\(\(value\) => value \+ 1\)/);
  assert.match(screen, /cache: 'no-store'/);
  assert.match(screen, /credentials: 'omit'/);
  assert.doesNotMatch(screen, /localStorage|indexedDB|NativeOffline|OfflineCache/);
});
