import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Linux desktop filename and running window identity match the application id', async () => {
  const [packageSource, config] = await Promise.all([
    readFile(new URL('../electron/package.json', import.meta.url), 'utf8'),
    readFile(new URL('../electron/electron-builder.config.js', import.meta.url), 'utf8'),
  ]);
  const electronPackage = JSON.parse(packageSource);
  const appId = config.match(/appId:\s*'([^']+)'/)?.[1];

  assert.equal(appId, 'com.joshuaargent.cathoscroll');
  assert.equal(electronPackage.desktopName, `${appId}.desktop`);
  assert.match(config, /linux:\s*\{[\s\S]*?syncDesktopName:\s*true/);
});
