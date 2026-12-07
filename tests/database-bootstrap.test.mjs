import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [bootstrap, readme] = await Promise.all([
  readFile(new URL('../docs/cathoscroll-database-bootstrap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../README.md', import.meta.url), 'utf8'),
]);

test('database bootstrap includes the live analytics release reset marker', () => {
  assert.match(
    bootstrap,
    /CREATE TABLE IF NOT EXISTS catho_private\.analytics_release_resets\\s*\\(\\s*reset_key text PRIMARY KEY,\\s*applied_at timestamptz NOT NULL DEFAULT statement_timestamp\\(\\)/,
  );
});

test('README database object counts match the canonical bootstrap', () => {
  const tableNames = [...bootstrap.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\\s+((?:public|catho_private)\\.[\\w"]+)/gi)];
  const indexCount = [...bootstrap.matchAll(/CREATE (?:UNIQUE )?INDEX(?: IF NOT EXISTS)?/gi)].length;
  const functionNames = [...bootstrap.matchAll(/CREATE(?: OR REPLACE)? FUNCTION\\s+([\\w."]+)/gi)].map((match) => match[1].toLowerCase());
  const uniqueFunctionCount = new Set(functionNames).size;
  const triggerCount = [...bootstrap.matchAll(/CREATE TRIGGER\\b/gi)].length;
  const policyCount = [...bootstrap.matchAll(/CREATE POLICY\\b/gi)].length;

  assert.equal(tableNames.length, 51);
  assert.equal(indexCount, 93);
  assert.equal(uniqueFunctionCount, 106);
  assert.equal(triggerCount, 34);
  assert.equal(policyCount, 32);
  assert.match(readme, /recreates 51 application tables, constraints, 93 explicit indexes/);
  assert.match(readme, /106 unique functions, 34 application\\/Auth triggers, 32 RLS policies/);
});
