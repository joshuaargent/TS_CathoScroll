import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const styles = await readFile(new URL('../src/app/globals.css', import.meta.url), 'utf8');
const nativeStyles = await readFile(new URL('../native/style.css', import.meta.url), 'utf8');
const nativeMain = await readFile(new URL('../native/main.tsx', import.meta.url), 'utf8');
const navbarView = await readFile(new URL('../src/components/layout/NavbarView.tsx', import.meta.url), 'utf8');

test('search route does not render a route-level skeleton on initial navigation', async () => {
  await assert.rejects(
    access(new URL('../src/app/search/loading.tsx', import.meta.url)),
    { code: 'ENOENT' }
  );
});

test('mobile and desktop website page headings use the native app top offset', () => {
  // Both shells reserve the same 4rem NavbarView spacer.
  assert.ok(navbarView.includes('{showSpacer && <div className="h-16" />}'));

  // Both shells then use 3rem of page-container top padding and remove any
  // additional top margin on the first heading wrapper.
  assert.ok(styles.includes('html:not(.native-app) body > main.flex-1 > .container.py-12'));
  assert.ok(styles.includes('padding-top: 3rem !important;'));
  assert.ok(styles.includes('> :first-child {\n  margin-top: 0 !important;'));
  assert.ok(nativeStyles.includes('.native-content > .container.py-12 > :first-child'));
  assert.ok(nativeStyles.includes('margin-top: 0;'));
  assert.ok(nativeStyles.includes('.native-content > .container.py-12 > header.py-12'));
  assert.ok(nativeStyles.includes('padding-top: 0;'));

  // The web-only selectors must never apply in the native shell.
  assert.ok(styles.includes('html:not(.native-app)'));
  assert.ok(nativeMain.includes("document.documentElement.classList.add('native-app')"));
  assert.doesNotMatch(styles, /@media\s*\(min-width:\s*768px\)[\s\S]*?page-title placement/);
});

test('native title spacing styles remain separate and untouched by website rules', () => {
  assert.match(nativeStyles, /\.native-content > \.container\.py-12 > :first-child \{\s*margin-top: 0;/);
  assert.match(nativeStyles, /\.native-content > \.container\.py-12 > header\.py-12 \{\s*padding-top: 0;/);
  assert.doesNotMatch(nativeStyles, /html:not\(\.native-app\)/);
});

test('native search does not render a first-load skeleton', () => {
  assert.ok(!nativeMain.includes("route?.kind === 'search' && !catalogue"));
  assert.ok(nativeMain.includes("route?.kind === 'bookmarks' && !catalogue"));
});
