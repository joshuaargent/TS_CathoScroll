import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [route, screen, router, navigation] = await Promise.all([
  readFile(new URL('../src/app/api/admin/sponsors/native/route.ts', import.meta.url), 'utf8'),
  readFile(new URL('../native/admin-sponsors.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../native/main.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/components/admin/AdminNavigation.tsx', import.meta.url), 'utf8'),
]);

test('native sponsor administration is administrator-only, rate-limited and private', () => {
  assert.match(route, /isSameOriginOrNativeRequest/);
  assert.match(route, /getAdminSessionFromRequest/);
  assert.match(route, /if \(!isAdmin\)/);
  assert.match(route, /checkApiRateLimit/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.match(route, /get_admin_sponsor_financials/);
  assert.match(route, /get_admin_sponsor_campaign_analytics/);
  assert.match(route, /display_name,username/);
  assert.match(route, /select\\('id,display_name,username'\\)/);\n  assert.doesNotMatch(route, /profiles[^;]{0,120}(?:email|phone|bank_account)/i);
});

test('native sponsor administration uses existing audited server endpoints', () => {
  for (const endpoint of [
    '/api/admin/sponsors',
    '/api/admin/sponsors/',
    '/members',
    '/invoices',
    '/payments',
    '/refunds',
    '/api/admin/sponsor-campaigns',
  ]) assert.ok(screen.includes(endpoint), `Missing native sponsor operation endpoint: ${endpoint}`);
  for (const operation of [
    'admin_set_sponsor_member_status',
    'admin_record_sponsor_payment',
    'admin_record_sponsor_refund',
  ]) {
    assert.doesNotMatch(screen, new RegExp(operation), 'Native client must not call privileged database RPCs directly.');
  }
  assert.match(screen, /bankTransactionKey/);
  assert.match(screen, /balance_minor/);
  assert.match(screen, /refund_of_payment_id/);
  assert.match(screen, /Approval unavailable/);
});

test('native sponsor routes are connected without putting sponsor or financial data in offline storage', () => {
  assert.match(router, /sponsors\|sponsor-campaigns/);
  assert.match(router, /NativeAdminSponsors/);
  assert.match(navigation, /Sponsors and campaigns/);
  assert.match(screen, /credentials: 'omit'/);
  assert.match(screen, /cache: 'no-store'/);
  assert.doesNotMatch(screen, /localStorage|indexedDB|NativeOffline|OfflineCache/);
});
