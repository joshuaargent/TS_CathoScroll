import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createCathoSecureStorage } from '../plugins/electron-sqlite/electron/dist/secure-storage-core.mjs';

async function fixture(t, options = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'cathoscroll-secure-storage-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const safeStorage = {
    isEncryptionAvailable: () => options.available !== false,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (value) => Buffer.from('encrypted:' + value.split('').reverse().join('')),
    decryptString: (value) => {
      const text = value.toString();
      if (!text.startsWith('encrypted:')) throw new Error('Invalid ciphertext');
      return text.slice(10).split('').reverse().join('');
    },
  };
  const CathoSecureStorage = createCathoSecureStorage({
    app: { getPath: () => directory },
    safeStorage,
    platform: 'linux',
    getDevServerUrl: () => options.devServerUrl ?? '',
  });
  const context = { config: options.hosted ? { server: { url: 'https://example.test' } } : {} };
  return { storage: new CathoSecureStorage(context), context, directory };
}

test('stores encrypted session values across instances and removes them', async (t) => {
  const { storage, directory } = await fixture(t);
  const key = 'cathoscroll.auth.v1';
  assert.deepEqual(await storage.get({ key }), { value: null });
  await storage.set({ key, value: 'session secret' });
  const files = await readdir(path.join(directory, 'secure-auth'));
  assert.equal(files.length, 1);
  assert.ok(
    !(await readFile(path.join(directory, 'secure-auth', files[0]), 'utf8')).includes(
      'session secret'
    )
  );
  const reopened = new storage.constructor(storage.context);
  assert.deepEqual(await reopened.get({ key }), { value: 'session secret' });
  await reopened.set({ key, value: 'refreshed token' });
  assert.deepEqual(await storage.get({ key }), { value: 'refreshed token' });
  await reopened.remove({ key });
  assert.deepEqual(await storage.get({ key }), { value: null });
});

test('rejects hosted wrappers, unavailable encryption, invalid keys and corrupt data', async (t) => {
  const key = 'cathoscroll.auth.v1';
  const hosted = await fixture(t, { hosted: true });
  await assert.rejects(hosted.storage.get({ key }), /hosted/);
  const unavailable = await fixture(t, { available: false });
  await assert.rejects(unavailable.storage.set({ key, value: 'secret' }), /unavailable/);
  const { storage, directory } = await fixture(t);
  await assert.rejects(storage.set({ key: '../other', value: 'secret' }), /Invalid/);
  await storage.set({ key, value: 'secret' });
  const [file] = await readdir(path.join(directory, 'secure-auth'));
  await writeFile(path.join(directory, 'secure-auth', file), 'corrupt');
  await assert.rejects(storage.get({ key }), /Invalid ciphertext/);
});

test('a configured Electron development server cannot access secure storage', async (t) => {
  const { storage } = await fixture(t, { devServerUrl: 'http://localhost:3000' });
  await assert.rejects(storage.get({ key: 'cathoscroll.auth.v1' }), /hosted/);
});

test('tightens existing secure-storage directory and file permissions', async (t) => {
  const { storage, directory } = await fixture(t);
  if (process.platform === 'win32') return;
  if (process.platform !== 'win32') await chmod(directory, 0o755);
  const secureDirectory = path.join(directory, 'secure-auth');
  await mkdir(secureDirectory, { mode: 0o777 });
  await chmod(secureDirectory, 0o755);

  const key = 'cathoscroll.auth.v1';
  await storage.set({ key, value: 'synthetic secret' });
  const [name] = await readdir(secureDirectory);
  const file = path.join(secureDirectory, name);
  await chmod(file, 0o644);
  await chmod(secureDirectory, 0o755);
  assert.deepEqual(await storage.get({ key }), { value: 'synthetic secret' });

  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  assert.equal((await stat(secureDirectory)).mode & 0o777, 0o700);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
});
