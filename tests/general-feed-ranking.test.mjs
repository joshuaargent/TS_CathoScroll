import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('signed-out home feed uses the general ranking RPC', () => {
  const page = read('../src/app/page.tsx');
  assert.match(page, /getPublicGeneralTopicPage\(null, 24\)/);
  assert.match(page, /generalRanked/);
  assert.doesNotMatch(page, /getPublishedTopicPage/);
});

test('general feed API validates cursors and uses the ranked page loader', () => {
  const route = read('../src/app/api/content/general-feed/route.ts');
  assert.match(route, /getPublicGeneralTopicPage/);
  assert.match(route, /readBoundedJson/);
  assert.match(route, /checkTrustedIpRateLimit/);
  assert.match(route, /isSameOriginOrNativeRequest\(request, true\)/);
  assert.match(route, /Invalid general-feed cursor/);
});

test('public general ranking is aggregate-based and avoids account history', () => {
  const bootstrap = read('../docs/cathoscroll-database-bootstrap.sql');
  const fnStart = bootstrap.lastIndexOf('CREATE OR REPLACE FUNCTION public.get_public_general_topic_page');
  assert.ok(fnStart >= 0, 'emergency bootstrap includes the public ranking function');
  const fnEnd = bootstrap.indexOf('$function$;', fnStart);
  assert.ok(fnEnd > fnStart, 'public ranking function has a complete body');
  const fn = bootstrap.slice(fnStart, fnEnd);
  assert.match(fn, /catho_private\.feed_analytics_daily/);
  assert.match(fn, /viewable_impressions/);
  assert.match(fn, /completions/);
  assert.match(fn, /active_duration_ms/);
  assert.match(fn, /skips/);
  assert.match(fn, /public\.topic_likes/);
  assert.match(fn, /public\.bookmarks/);
  assert.match(fn, /public\.comments/);
  assert.doesNotMatch(fn, /auth\.uid\(\)|public\.progress/);
  assert.match(fn, /streak >= 2/);
  assert.match(fn, /t\.id = \(\(ranked_topics -> c\.slug\) ->> \(\(a\.entry ->> 'offset'\)::integer\)\)/);
  assert.doesNotMatch(fn, /jsonb_array_elements_text/);
});

test('general-ranked public feed does not locally shuffle server-ranked pages', () => {
  const core = read('../src/components/topic/TopicFeedCore.tsx');
  assert.match(core, /personalized \|\| generalRanked \? topics : shuffle\(topics\)/);
  assert.match(core, /personalized \|\| generalRanked \? result\.topics : shuffle\(result\.topics\)/);
});

test('native feed uses the same personalisation consent gate and general ranking', () => {
  const native = read('../native/main.tsx');
  assert.match(native, /get_my_personalization_status/);
  assert.match(native, /loadNativeGeneralFeedPage/);
  assert.match(native, /generalRanked=\{feedGeneralRanked\}/);
  assert.match(native, /'userId' in cursor/);
});

test('general-feed ranking RPC is reachable only through the rate-limited server endpoint', () => {
  const content = read('../src/lib/content.ts');
  const bootstrap = read('../docs/cathoscroll-database-bootstrap.sql');
  const productionUpgrade = read('../docs/cathoscroll-production-upgrade-2.4.0.sql');
  const consentUpgrade = read('../docs/analytics-consent-and-sponsor-opt-out-upgrade.sql');
  const productionUpgrade251 = read('../docs/cathoscroll-production-upgrade-2.5.1.sql');
  const productionPrepare251 = read('../docs/cathoscroll-production-prepare-2.5.1.sql');
  const loaderStart = content.indexOf('export async function getPublicGeneralTopicPage(');
  assert.ok(loaderStart >= 0);
  assert.match(content.slice(loaderStart), /createServiceRoleClient\(\)/);
  const bootstrapFunctionStart = bootstrap.lastIndexOf('CREATE OR REPLACE FUNCTION public.get_public_general_topic_page');
  const bootstrapFunctionEnd = bootstrap.indexOf('$function$;', bootstrapFunctionStart) + '$function$;'.length;
  const upgradeFunctionStart = productionUpgrade251.lastIndexOf('CREATE OR REPLACE FUNCTION public.get_public_general_topic_page');
  const upgradeFunctionEnd = productionUpgrade251.indexOf('$function$;', upgradeFunctionStart) + '$function$;'.length;
  assert.ok(bootstrapFunctionStart >= 0 && bootstrapFunctionEnd > bootstrapFunctionStart);
  assert.ok(upgradeFunctionStart >= 0 && upgradeFunctionEnd > upgradeFunctionStart);
  const bootstrapFunction = bootstrap.slice(bootstrapFunctionStart, bootstrapFunctionEnd);
  const upgradeFunction = productionUpgrade251.slice(upgradeFunctionStart, upgradeFunctionEnd);
  assert.equal(upgradeFunction, bootstrapFunction, 'fresh installs and the 2.5.1 upgrade must install the same general-feed function');
  assert.match(upgradeFunction, /t\.id = \(\(ranked_topics -> c\.slug\) ->> \(\(a\.entry ->> 'offset'\)::integer\)\)/);
  for (const sql of [bootstrap, productionUpgrade251]) {
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_public_general_topic_page\(jsonb,integer\) FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.get_public_general_topic_page\(jsonb,integer\) TO service_role/);
    assert.match(sql, /NOTIFY pgrst, 'reload schema'/);
    assert.doesNotMatch(sql, /GRANT EXECUTE ON FUNCTION public\.get_public_general_topic_page\(jsonb,integer\) TO anon,authenticated/);
  }

  assert.match(productionPrepare251, /GRANT EXECUTE ON FUNCTION public\\.get_public_general_topic_page\\(jsonb,integer\\) TO service_role/);
  assert.doesNotMatch(productionPrepare251, /REVOKE ALL ON FUNCTION public\\.get_public_general_topic_page/);
  assert.doesNotMatch(productionPrepare251, /GRANT EXECUTE ON FUNCTION public\\.get_public_general_topic_page\\(jsonb,integer\\) TO anon,authenticated/);
  assert.match(productionPrepare251, /NOTIFY pgrst, 'reload schema'/);

  for (const historicalSql of [productionUpgrade, consentUpgrade]) {
    assert.match(historicalSql, /REVOKE ALL ON FUNCTION public\.get_public_general_topic_page\(jsonb,integer\) FROM PUBLIC;/);
    assert.match(historicalSql, /GRANT EXECUTE ON FUNCTION public\.get_public_general_topic_page\(jsonb,integer\) TO anon,authenticated;/);
    assert.doesNotMatch(historicalSql, /GRANT EXECUTE ON FUNCTION public\.get_public_general_topic_page\(jsonb,integer\) TO service_role/);
  }
});

test('server-rendered general feed shares the pagination endpoint trusted-IP limit', () => {
  const page = read('../src/app/page.tsx');
  const rateLimit = read('../src/lib/security/api-rate-limit.ts');
  const route = read('../src/app/api/content/general-feed/route.ts');
  assert.match(page, /checkTrustedIpRateLimitHeaders/);
  assert.match(page, /'general-feed:ip'/);
  assert.match(rateLimit, /export async function checkTrustedIpRateLimitHeaders/);
  assert.match(route, /checkTrustedIpRateLimit\(\s*request,\s*'general-feed:ip'/);
});
