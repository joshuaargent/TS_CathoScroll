import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('sign-in return navigation validates same-origin URLs before redirecting', async () => {
  const source = await readFile(new URL('../src/app/signin/page.tsx', import.meta.url), 'utf8');

  assert.match(source, /new URL\(requestedPath, window\.location\.origin\)/);
  assert.match(source, /candidate\.origin === window\.location\.origin/);
  assert.match(source, /candidate\.pathname\}\$\{candidate\.search\}\$\{candidate\.hash\}/);
  assert.match(source, /window\.location\.replace\(destination\)/);
  assert.doesNotMatch(source, /window\.location\.replace\(requestedPath\)/);
});

test('external, protocol-relative and non-HTTP URLs fail the same-origin check', () => {
  const origin = 'https://www.cathoscroll.com';
  const inputs = [
    'https://attacker.example/phishing',
    '//attacker.example/phishing',
    'javascript:alert(1)',
    'data:text/html,phishing',
  ];

  for (const input of inputs) {
    const candidate = new URL(input, origin);
    assert.notEqual(candidate.origin, origin, `Expected ${input} to be rejected`);
  }
});

test('local protected destinations remain valid return paths', () => {
  const origin = 'https://www.cathoscroll.com';
  const inputs = ['/account', '/bookmarks', '/appeal', '/sponsor', '/notifications'];

  for (const input of inputs) {
    const candidate = new URL(input, origin);
    assert.equal(candidate.origin, origin);
    assert.ok(candidate.pathname.startsWith('/'));
  }
});
