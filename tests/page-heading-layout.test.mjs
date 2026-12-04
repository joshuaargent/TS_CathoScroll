import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const styles = await readFile(new URL('../src/app/globals.css', import.meta.url), 'utf8');
const nativeStyles = await readFile(new URL('../native/style.css', import.meta.url), 'utf8');
const nativeMain = await readFile(new URL('../native/main.tsx', import.meta.url), 'utf8');

test('search route does not render a route-level skeleton on initial navigation', async () => {
  await assert.rejects(
    access(new URL('../src/app/search/loading.tsx', import.meta.url)),
    { code: 'ENOENT' }
  );
});

test('mobile and desktop website page headings use the native app top spacing', () => {
  assert.ok(styles.includes('html:not(.native-app) main > .container.py-12 > :first-child'));
  assert.ok(styles.includes('html:not(.native-app) main > .container.py-12 > header.py-12'));
  assert.ok(nativeStyles.includes('.native-content > .container.py-12 > :first-child'));
  assert.ok(nativeStyles.includes('.native-content > .container.py-12 > header.py-12'));
  assert.ok(nativeMain.includes("document.documentElement.classList.add('native-app')"));
  assert.match(styles, /padding-top: 3rem !important;/);
  assert.match(styles, /margin-block-start: 0 !important;/);
  assert.doesNotMatch(styles, /@media\s*\(min-width:\s*768px\)[\s\S]*?Standardise page-title placement/);
});

test('native search does not render a first-load skeleton', () => {
  assert.ok(!nativeMain.includes("route?.kind === 'search' && !catalogue"));
  assert.ok(nativeMain.includes("route?.kind === 'bookmarks' && !catalogue"));
});
