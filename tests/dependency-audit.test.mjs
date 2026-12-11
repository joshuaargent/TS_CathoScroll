import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyAuditReport } from '../scripts/audit-dependencies.mjs';

test('dependency audit accepts only the documented glob advisory', () => {
  const result = classifyAuditReport({
    vulnerabilities: {
      glob: {
        via: [{ url: 'https://github.com/advisories/GHSA-C6WH-W8C3-CV3G' }],
      },
    },
  });

  assert.equal(result.allowed, true);
  assert.deepEqual(result.advisoryIds, ['GHSA-C6WH-W8C3-CV3G']);
  assert.deepEqual(result.errors, []);
});

test('dependency audit follows transitive chains but rejects any additional advisory', () => {
  const result = classifyAuditReport({
    vulnerabilities: {
      'workbox-build': { via: ['glob'] },
      glob: {
        via: [
          { url: 'https://github.com/advisories/GHSA-C6WH-W8C3-CV3G' },
          { url: 'https://github.com/advisories/GHSA-FAKE-0000-0000' },
        ],
      },
    },
  });

  assert.equal(result.allowed, false);
  assert.ok(result.errors.some((error) => error.includes('GHSA-FAKE-0000-0000')));
});

test('dependency audit fails closed for malformed or unresolved reports', () => {
  assert.equal(classifyAuditReport({}).allowed, false);
  assert.equal(classifyAuditReport({ vulnerabilities: { glob: { via: [] } } }).allowed, false);
});
