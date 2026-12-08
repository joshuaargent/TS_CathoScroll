import test from 'node:test';
import assert from 'node:assert/strict';

import { classifyAuditReport } from '../scripts/audit-dependencies.mjs';

const allowedAdvisory = {
  source: 1,
  name: 'glob',
  title: 'glob vulnerable to absolute ignore pattern bypass',
  url: 'https://github.com/advisories/GHSA-c6wh-w8c3-cv3g',
  severity: 'moderate',
};

test('allows only the explicitly documented transitive glob advisory', () => {
  const result = classifyAuditReport({
    vulnerabilities: {
      glob: { via: [allowedAdvisory] },
      'workbox-build': { via: ['glob'] },
      'workbox-build': { via: ['micromatch'] },
    },
  });

  assert.equal(result.allowed, true);
  assert.deepEqual(result.advisoryIds, ['GHSA-C6WH-W8C3-CV3G']);
  assert.deepEqual(result.errors, []);
});

test('fails when any package has a different advisory', () => {
  const result = classifyAuditReport({
    vulnerabilities: {
      glob: { via: [allowedAdvisory] },
      minimatch: {
        via: [{
          source: 2,
          name: 'minimatch',
          title: 'A different high severity vulnerability',
          url: 'https://github.com/advisories/GHSA-AAAA-BBBB-CCCC',
        }],
      },
    },
  });

  assert.equal(result.allowed, false);
  assert.ok(result.errors.some((error) => error.includes('GHSA-AAAA-BBBB-CCCC')));
});

test('allows cyclic transitive dependency paths when they terminate in the approved advisory', () => {
  const result = classifyAuditReport({
    vulnerabilities: {
      glob: { via: [allowedAdvisory] },
      'workbox-build': { via: ['del', 'glob'] },
      del: { via: ['workbox-build', 'glob'] },
    },
  });

  assert.equal(result.allowed, true);
  assert.deepEqual(result.advisoryIds, ['GHSA-C6WH-W8C3-CV3G']);
  assert.deepEqual(result.errors, []);
});

test('fails when a transitive advisory chain cannot be resolved', () => {
  const result = classifyAuditReport({
    vulnerabilities: {
      workbox: { via: ['unknown-transitive-package'] },
    },
  });

  assert.equal(result.allowed, false);
  assert.ok(result.errors.some((error) => error.includes('unknown-transitive-package')));
});

test('fails when npm audit does not return a vulnerability map', () => {
  const result = classifyAuditReport({ metadata: { vulnerabilities: { total: 0 } } });

  assert.equal(result.allowed, false);
  assert.ok(result.errors.length > 0);
});
