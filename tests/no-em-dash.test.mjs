import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const excludedDirectories = new Set([
  '.git',
  '.next',
  '.turbo',
  'coverage',
  'dist',
  'build',
  'node_modules',
  'Pods',
  '.gradle',
]);
const excludedRelativeDirectories = [
  'android/app/src/main/assets',
  'electron/app',
  'electron/generated',
].map((path) => path.replaceAll('/', '\\'));
const textExtensions = new Set([
  '.cjs',
  '.css',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.sql',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
  '.mdx',
  '.svg',
  '.sh',
  '.toml',
  '.gradle',
  '.properties',
  '.java',
  '.kt',
  '.plist',
  '.entitlements',
  '.xcconfig',
  '.yml',
  '.yaml',
]);
const emDash = String.fromCodePoint(0x2014);

async function collectTextFiles(directory, files = []) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const relativeDirectory = relative(root, join(directory, entry.name)).replaceAll('/', '\\');
      const isGeneratedApplicationAsset = excludedRelativeDirectories.some(
        (excluded) => relativeDirectory === excluded || relativeDirectory.startsWith(excluded + '\\')
      );
      if (!excludedDirectories.has(entry.name) && !isGeneratedApplicationAsset) {
        await collectTextFiles(join(directory, entry.name), files);
      }
      continue;
    }

    const extension = entry.name.slice(entry.name.lastIndexOf('.')).toLowerCase();
    if (entry.isFile() && textExtensions.has(extension)) {
      files.push(join(directory, entry.name));
    }
  }

  return files;
}

test('repository text files use standard hyphens instead of em dashes', async () => {
  const files = await collectTextFiles(root);
  const matches = [];

  for (const file of files) {
    const content = await readFile(file, 'utf8');
    if (content.includes(emDash)) {
      matches.push(relative(root, file));
    }
  }

  assert.deepEqual(matches, [], 'Replace em dashes with standard hyphens in these files');
});
