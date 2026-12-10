import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('sign-in return navigation validates same-origin URLs', async () => {
  const source = await readFile(new URL('../src/app/signin/page.tsx', import.meta.url), 'utf8');
  assert.match(source, /new URL\\(requestedPath, window\\.location\\.origin\\)/);
  assert.match(source, /candidate\\.origin === window\\.location\\.origin/);
  assert.match(source, /window\\.location\\.replace\\(destination\\)/);
  assert.doesNotMatch(source, /window\\.location\\.replace\\(requestedPath\\)/);
});
