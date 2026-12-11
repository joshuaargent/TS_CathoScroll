import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../src/lib/supabase/admin.ts', import.meta.url), 'utf8');

test('native CORS permits every API method used by the native application', () => {
  const match = /Access-Control-Allow-Methods', '([^']+)'/.exec(source);
  assert.ok(match, 'native CORS must declare its allowed methods');
  const methods = new Set(match[1].split(',').map((method) => method.trim()));
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS']) {
    assert.ok(methods.has(method), `native CORS must allow ${method}`);
  }
  assert.match(source, /Access-Control-Allow-Headers', 'Authorization, Content-Type'/);
});
