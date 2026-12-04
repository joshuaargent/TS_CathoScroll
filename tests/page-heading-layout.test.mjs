import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const styles = await read('src/app/globals.css');
const nativeStyles = await read('native/style.css');
const nativeMain = await read('native/main.tsx');
const navbarView = await read('src/components/layout/NavbarView.tsx');

test('search route does not render a route-level skeleton on initial navigation', async () => {
  await assert.rejects(
    access(new URL('../src/app/search/loading.tsx', import.meta.url)),
    { code: 'ENOENT' }
  );
});

test('website page headers use the same top offset across both page structures', async () => {
  assert.ok(navbarView.includes('{showSpacer && <div className="h-16" />}'));

  // The outer app shell renders each route inside a main element. Some routes
  // put the padded container on that route main; others render it one level in.
  assert.match(styles, /body > main\.flex-1 > main\.container\.py-12/);
  assert.match(styles, /body > main\.flex-1 > main > \.container\.py-12/);
  assert.match(styles, /padding-top: 3rem !important;/);
  assert.match(styles, /main\.container\.py-12 > :first-child,[\s\S]*main > \.container\.py-12 > :first-child\s*\{\s*margin-top: 0 !important;/);

  // Verify the routes called out for inconsistent spacing use one of the two
  // structures covered by the selectors.
  const [search, categories, signin, signup, download, learn] = await Promise.all([
    read('src/app/search/page.tsx'),
    read('src/app/categories/page.tsx'),
    read('src/components/auth/SigninForm.tsx'),
    read('src/components/auth/SignupFormView.tsx'),
    read('src/components/download/DownloadContent.tsx'),
    read('src/components/learn/LearnContent.tsx'),
  ]);
  assert.match(search, /<main className="container py-12">/);
  assert.match(categories, /<main className="container py-12">/);
  for (const page of [signin, signup, download, learn]) {
    assert.match(page, /className="container py-12"/);
  }

  // Contact's PageHeader uses its own vertical padding, so remove that padding
  // in addition to the page container's standard 3rem offset.
  assert.match(styles, /main\.container\.py-12 > header\.py-12\s*\{\s*padding-top: 0 !important;/);

  assert.ok(nativeStyles.includes('.native-content > .container.py-12 > :first-child'));
  assert.ok(nativeStyles.includes('.native-content > .container.py-12 > header.py-12'));
  assert.ok(nativeMain.includes("document.documentElement.classList.add('native-app')"));
});

test('native title spacing rules remain unchanged and isolated from website rules', async () => {
  const nativeStyles = await read('native/style.css');
  assert.match(nativeStyles, /\.native-content > \.container\.py-12 > :first-child \{\s*margin-top: 0;/);
  assert.match(nativeStyles, /\.native-content > \.container\.py-12 > header\.py-12 \{\s*padding-top: 0;/);
  assert.doesNotMatch(nativeStyles, /html:not\(\.native-app\)/);
  assert.match(styles, /html:not\(\.native-app\)/);
});

test('native search does not render a first-load skeleton', () => {
  assert.ok(!nativeMain.includes("route?.kind === 'search' && !catalogue"));
  assert.ok(nativeMain.includes("route?.kind === 'bookmarks' && !catalogue"));
});
