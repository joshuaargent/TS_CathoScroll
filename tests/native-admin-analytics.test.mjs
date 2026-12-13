import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [route, screen] = await Promise.all([
  readFile(new URL('../src/app/api/admin/analytics/native/route.ts', import.meta.url), 'utf8'),
  readFile(new URL('../native/admin-analytics.tsx', import.meta.url), 'utf8'),
]);

test('native analytics endpoint is admin-only, rate-limited and does not cache analytics', () => {
  assert.match(route, /isSameOriginOrNativeRequest/);
  assert.match(route, /getAdminSessionFromRequest/);
  assert.match(route, /if \(!isAdmin\)/);
  assert.match(route, /checkApiRateLimit/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.match(route, /get_admin_analytics_overview/);
  assert.match(route, /get_admin_analytics_series/);
  assert.match(route, /get_admin_analytics_deep_dive/);
  assert.match(route, /overviewResult\.error \|\| seriesResult\.error \|\| deepDiveResult\.error/);
});

test('native analytics displays category, topic, sponsor, comment and daily breakdowns', () => {
  assert.match(screen, /\/api\/admin\/analytics\/native/);
  assert.match(screen, /cache: 'no-store'/);
  assert.match(screen, /Category performance/);
  assert.match(screen, /Topic performance/);
  assert.match(screen, /Sponsor performance/);
  assert.match(screen, /Comment performance/);
  assert.match(screen, /Daily activity/);
  assert.match(screen, /data\.comments\.map/);
});
