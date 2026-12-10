import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const origin = 'https://www.cathoscroll.com';
const allowedRoots = ['/account', '/bookmarks', '/appeal', '/notifications', '/sponsor', '/admin'];

function resolveSafeReturnPath(requestedPath) {
  if (!requestedPath) return '/account';

  try {
    const candidate = new URL(requestedPath, origin);
    const allowed = allowedRoots.some(
      (root) => candidate.pathname === root || candidate.pathname.startsWith(`${root}/`)
    );

    return candidate.origin === origin && allowed
      ? `${candidate.pathname}${candidate.search}${candidate.hash}`
      : '/account';
  } catch {
    return '/account';
  }
}

test('sign-in return navigation validates and allowlists destinations before redirecting', async () => {
  const source = await readFile(new URL('../src/app/signin/page.tsx', import.meta.url), 'utf8');

  assert.match(source, /new URL\(requestedPath, window\.location\.origin\)/);
  assert.match(source, /candidate\.origin === window\.location\.origin/);
  assert.match(source, /allowedReturnPathRoots\.some/);
  assert.match(source, /window\.location\.replace\(destination\)/);
  assert.doesNotMatch(source, /window\.location\.replace\(requestedPath\)/);
});

test('external, protocol-relative and non-HTTP URLs fall back to the account page', () => {
  const inputs = [
    'https://attacker.example/phishing',
    '//attacker.example/phishing',
    'javascript:alert(1)',
    'data:text/html,phishing',
  ];

  for (const input of inputs) {
    assert.equal(resolveSafeReturnPath(input), '/account');
  }
});

test('only protected local routes and their nested paths are retained', () => {
  for (const root of allowedRoots) {
    assert.equal(resolveSafeReturnPath(root), root);
    assert.equal(resolveSafeReturnPath(`${root}/nested?tab=1#section`), `${root}/nested?tab=1#section`);
  }

  assert.equal(resolveSafeReturnPath('/signin'), '/account');
  assert.equal(resolveSafeReturnPath('/'), '/account');
  assert.equal(resolveSafeReturnPath('/accounting'), '/account');
  assert.equal(resolveSafeReturnPath('/account/../signin'), '/account');
});

test('missing and malformed destinations fall back to the account page', () => {
  assert.equal(resolveSafeReturnPath(null), '/account');
  assert.equal(resolveSafeReturnPath('http://['), '/account');
});
