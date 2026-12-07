import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [fontConfig, globalStyles] = await Promise.all([
  readFile(new URL('../src/lib/fonts.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/app/globals.css', import.meta.url), 'utf8'),
]);

test('JetBrains Mono uses a distinct Next.js font variable and Tailwind token', () => {
  assert.match(fontConfig, /variable: '--font-jetbrains-mono'/);
  assert.match(globalStyles, /--font-mono: var\\(--font-jetbrains-mono\\), monospace;/);
  assert.doesNotMatch(globalStyles, /--font-mono: var\\(--font-mono\\)/);
});
