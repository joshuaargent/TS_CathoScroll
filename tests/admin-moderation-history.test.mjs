import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [upgrade, bootstrap, route] = await Promise.all([
  readFile(new URL('../docs/cathoscroll-production-upgrade-moderation-undo-redo.sql', import.meta.url), 'utf8'),
  readFile(new URL('../docs/cathoscroll-database-bootstrap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../src/app/api/admin/moderation-history/route.ts', import.meta.url), 'utf8'),
]);

function extractLastFunction(source, signature) {
  const start = source.lastIndexOf(signature);
  assert.notEqual(start, -1, `Missing SQL function: ${signature}`);
  const endMarker = '$function$;';
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `Unterminated SQL function: ${signature}`);
  return source.slice(start, end + endMarker.length).replace(/\s+/g, ' ').trim();
}

test('fresh bootstrap and production upgrade define identical moderation history functions', () => {
  for (const signature of [
    'CREATE OR REPLACE FUNCTION public.admin_review_comment_report(',
    'CREATE OR REPLACE FUNCTION public.admin_undo_redo_comment_report(',
  ]) {
    assert.equal(
      extractLastFunction(bootstrap, signature),
      extractLastFunction(upgrade, signature),
      `Bootstrap and upgrade differ for ${signature}`,
    );
  }
});

test('review writes and undo/redo share the same actor-scoped transaction lock', () => {
  const review = extractLastFunction(upgrade, 'CREATE OR REPLACE FUNCTION public.admin_review_comment_report(');
  const history = extractLastFunction(upgrade, 'CREATE OR REPLACE FUNCTION public.admin_undo_redo_comment_report(');
  const lock = 'pg_catalog.pg_advisory_xact_lock( pg_catalog.hashtextextended(';

  assert.ok(review.includes(lock));
  assert.ok(review.indexOf('pg_advisory_xact_lock') < review.indexOf('FROM public.comment_reports'));
  assert.ok(history.includes(lock));
  assert.ok(history.indexOf('pg_advisory_xact_lock') < history.indexOf('SELECT * INTO h'));
});

test('redo selects the oldest eligible undone action and abandoned branches stay invalid', () => {
  const history = extractLastFunction(upgrade, 'CREATE OR REPLACE FUNCTION public.admin_undo_redo_comment_report(');
  const redoStart = history.indexOf(' ELSE SELECT * INTO h');
  const redoEnd = history.indexOf(' END IF;', redoStart);
  assert.notEqual(redoStart, -1);
  assert.notEqual(redoEnd, -1);
  const redoBranch = history.slice(redoStart, redoEnd);
  assert.match(redoBranch, /redone_at IS NULL AND redo_invalidated_at IS NULL/);
  assert.match(redoBranch, /newer\.undone_at IS NULL/);
  assert.match(redoBranch, /ORDER BY id ASC LIMIT 1 FOR UPDATE/);
  assert.doesNotMatch(redoBranch, /ORDER BY id DESC/);
  const review = extractLastFunction(upgrade, 'CREATE OR REPLACE FUNCTION public.admin_review_comment_report(');
  assert.match(history, /current_report->'comment_id' IS DISTINCT FROM h\.after_report->'comment_id'/);
  assert.match(history, /current_report->'comment_id' IS DISTINCT FROM h\.before_report->'comment_id'/);
  assert.match(review, /jsonb_build_object\(\s*'status', r\.status, 'admin_note', r\.admin_note/);
  assert.match(review, /'comment_id', r\.comment_id/);
  assert.match(review, /'comment_id', comment_reports\.comment_id/);
  assert.doesNotMatch(review, /to_jsonb\(r\)|to_jsonb\(comment_reports\)/);

  assert.match(review, /SET redo_invalidated_at = now\(\)/);
  assert.match(review, /redone_at IS NULL AND redo_invalidated_at IS NULL/);
});

test('moderation history preserves audit identifiers without blocking account deletion', () => {
  const tableStart = upgrade.indexOf('CREATE TABLE IF NOT EXISTS catho_private.admin_moderation_history');
  assert.notEqual(tableStart, -1);
  const tableEnd = upgrade.indexOf(');', tableStart);
  const table = upgrade.slice(tableStart, tableEnd + 2);
  assert.match(table, /actor_user_id uuid NOT NULL/);
  assert.match(table, /undone_by uuid/);
  assert.match(table, /redone_by uuid/);
  assert.doesNotMatch(table, /REFERENCES auth\.users/);
  assert.match(upgrade, /DROP CONSTRAINT IF EXISTS admin_moderation_history_actor_user_id_fkey/);
  assert.match(upgrade, /DROP CONSTRAINT IF EXISTS admin_moderation_history_undone_by_fkey/);
  assert.match(upgrade, /DROP CONSTRAINT IF EXISTS admin_moderation_history_redone_by_fkey/);
});

test('moderation history is isolated by the authenticated administrator identity', () => {
  const review = extractLastFunction(upgrade, 'CREATE OR REPLACE FUNCTION public.admin_review_comment_report(');
  const history = extractLastFunction(upgrade, 'CREATE OR REPLACE FUNCTION public.admin_undo_redo_comment_report(');

  assert.match(review, /reviewer_user_id IS NULL OR NOT EXISTS[\\s\\S]*?admin_users WHERE user_id = reviewer_user_id/);
  assert.match(review, /hashtextextended\\(reviewer_user_id::text, 0\\)/);
  assert.match(review, /WHERE actor_user_id = reviewer_user_id AND undone_at IS NOT NULL/);
  assert.match(review, /VALUES\\s*\\(\\s*reviewer_user_id,/);

  assert.match(history, /p_actor_user_id IS NULL OR NOT EXISTS[\\s\\S]*?admin_users WHERE user_id = p_actor_user_id/);
  assert.match(history, /hashtextextended\\(p_actor_user_id::text, 0\\)/);
  assert.equal((history.match(/WHERE actor_user_id = p_actor_user_id/g) ?? []).length, 2);
  assert.match(history, /undone_by = p_actor_user_id/);
  assert.match(history, /redone_by = p_actor_user_id/);

  assert.match(route, /getAdminSessionFromRequest\\(request\\)/);
  assert.match(route, /p_actor_user_id: user\\.id/);
  assert.doesNotMatch(route, /p_actor_user_id:\\s*parsed\\.value/);
});
