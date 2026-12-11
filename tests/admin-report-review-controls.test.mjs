import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('report review undo and redo controls appear directly beneath the latest reports heading and privacy note', async () => {
  const page = await read('src/app/admin/page.tsx');
  const heading = page.indexOf('<h2 className="text-2xl font-bold">Latest comment reports</h2>');
  const privacyNote = page.indexOf('Reporter identities are visible only here.', heading);
  const controls = page.indexOf('<AdminModerationHistoryControls />', heading);
  const reportList = page.indexOf('<AdminReportListClient', heading);

  assert.ok(heading >= 0);
  assert.match(page, /<main className="container py-12">/);
  assert.match(page, /<section className="mt-8 mb-12">[\\s\\S]*?Latest comment reports/);
  assert.ok(privacyNote > heading);
  assert.ok(controls > privacyNote);
  assert.ok(reportList > controls);
  assert.ok(page.indexOf('<AdminModerationHistoryControls />') === controls, 'controls must not appear above the reports section');

  const component = await read('src/components/admin/AdminModerationHistoryControls.tsx');
  assert.match(component, /Undo latest report review/);
  assert.match(component, /Redo report review/);
  assert.match(component, /Undo\/redo applies to your report-review actions only/);
  assert.match(component, /There is no report review to redo\./);
  assert.match(component, /className="mt-4 mb-6"/);
});

test('ordinary sign-in prompts lead to the account page while protected-route redirects remain supported', async () => {
  const prompt = await read('src/components/providers/SignInPromptProvider.tsx');
  const signInPage = await read('src/app/signin/page.tsx');

  assert.match(prompt, /<Link href="\/signin"/);
  assert.doesNotMatch(prompt, /returnTo|\?next=/);
  assert.match(signInPage, /requestedPath/);
  assert.match(signInPage, /let destination = '\/account'/);
  assert.match(signInPage, /candidate\.origin === window\.location\.origin/);
  assert.match(signInPage, /allowedReturnPathRoots/);
  assert.match(signInPage, /window\.location\.replace\(destination\)/);
  assert.doesNotMatch(signInPage, /window\.location\.replace\(requestedPath\)/);
  assert.doesNotMatch(signInPage, /router\.replace/);
});


test('download and notification navbar icons inherit theme-aware text colours', async () => {
  const navbar = await read('src/components/layout/NavbarView.tsx');
  const notification = await read('src/components/notifications/NotificationBellLink.tsx');

  assert.match(navbar, /<Download className="text-text-primary h-5 w-5" \/>/);
  assert.match(navbar, /font-medium text-text-primary transition-colors/);
  assert.match(navbar, /!text-text-primary transition-colors/);
  assert.doesNotMatch(navbar, /<Download className="[^"]*text-white/);
  assert.doesNotMatch(navbar, /font-medium text-white transition-colors/);
  assert.match(notification, /<Bell className="text-text-primary h-5 w-5" aria-hidden="true" \/>/);
});
