import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readWorkflow = () => readFile(
  new URL('../.github/workflows/desktop-release.yml', import.meta.url),
  'utf8'
);

test('Android release verification selects the most recent published stable APK without failing when no release exists', async () => {
  const workflow = await readWorkflow();

  assert.match(workflow, /releases\?per_page=100/);
  assert.match(workflow, /select\(\.draft == false and \.prerelease == false\)/);
  assert.match(workflow, /\.assets\[\]\?/);
  assert.match(workflow, /first \/\/ empty/);
  assert.match(workflow, /No previously published APK is available to verify signing continuity/);
});

test('Android signing transitions require an explicit release input and warn about reinstalling existing installs', async () => {
  const workflow = await readWorkflow();

  assert.match(workflow, /allow_android_signing_key_transition/);
  assert.match(workflow, /Signing continuity cannot be verified/);
  assert.match(workflow, /must uninstall\/reinstall/);
  assert.match(workflow, /Android update signing certificate matches the previous production release/);
});
