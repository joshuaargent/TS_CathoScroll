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

test('website page headers use the native container offset across route structures', async () => {
  assert.ok(navbarView.includes('{showSpacer && <div className="h-16" />}'));

  // Route content is nested under the flex app shell, but individual pages
  // introduce different numbers of main/component wrappers. The selector
  // must therefore target padded containers by ancestry, not exact depth.
  assert.match(styles, /html:not\(\.native-app\) body \.container:is\(\.py-12, \.pt-12\)/);
  assert.match(styles, /padding-top: 7rem !important;/);
  assert.match(styles, /\.container\.search-page-container\.py-12\s*\{\s*padding-top: 3rem !important;/);
  assert.match(styles, /html:not\(\.native-app\) body \.container:is\(\.py-12, \.pt-12\) > :first-child\s*\{\s*margin-top: 0 !important;/);

  const [search, categories, signin, signup, download, learn] = await Promise.all([
    read('src/app/search/page.tsx'),
    read('src/app/categories/page.tsx'),
    read('src/components/auth/SigninForm.tsx'),
    read('src/components/auth/SignupFormView.tsx'),
    read('src/components/download/DownloadContent.tsx'),
    read('src/components/learn/LearnContent.tsx'),
  ]);
  assert.match(search, /<div className="container py-12 search-page-container">/);
  assert.doesNotMatch(search, /<main className="container py-12">/);
  const [about, faq, cookies, privacy, terms, sponsor] = await Promise.all([
    read('src/app/about/page.tsx'),
    read('src/app/faq/page.tsx'),
    read('src/app/cookies/page.tsx'),
    read('src/app/privacy/page.tsx'),
    read('src/app/terms/page.tsx'),
    read('src/app/sponsor/page.tsx'),
  ]);

  // First-child heading wrappers must not add route-specific top margins.
  assert.doesNotMatch(download, /className="mt-12 mb-16"/);
  assert.doesNotMatch(learn, /className="mt-16 mb-16"/);
  assert.doesNotMatch(about, /className="mt-12 mb-16"/);
  assert.doesNotMatch(faq, /className="mt-8 mb-24"/);
  for (const page of [cookies, privacy, terms]) {
    assert.doesNotMatch(page, /className="mt-16 mb-16"/);
  }
  assert.match(sponsor, /<main className="container py-12">\\s*<div>\\s*<p className="text-accent/);
  assert.doesNotMatch(sponsor, /<main className="container py-12">\\s*<div className="mt-8"/);
  assert.doesNotMatch(sponsor, /className="mt-2 text-4xl/);

  assert.match(categories, /<div className="container py-12">/);
  assert.doesNotMatch(categories, /<main className="container py-12">/);
  const accountView = await read('src/components/account/AccountPageView.tsx');
  assert.match(accountView, /container pt-12 pb-0/);
  assert.match(accountView, /container py-12/);
  assert.match(styles, /\.container:is\(\.py-12, \.pt-12\) > :first-child/);

  for (const page of [signin, signup, download, learn]) {
    assert.match(page, /className="container py-12"/);
  }

  // Contact uses PageHeader's own vertical padding inside the page container.
  assert.match(styles, /\.container:is\(\.py-12, \.pt-12\) > header\.py-12\s*\{\s*padding-top: 0 !important;/);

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
