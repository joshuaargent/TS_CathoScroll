import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const styles = await readFile(new URL('../src/app/globals.css', import.meta.url), 'utf8');

test('search route does not render a route-level skeleton on initial navigation', async () => {
  await assert.rejects(
    access(new URL('../src/app/search/loading.tsx', import.meta.url)),
    { code: 'ENOENT' }
  );
});

test('page heading blocks share one responsive top offset across web and native shells', () => {
  assert.match(
    styles,
    /:is\(main, div\)\.container:has\(> :first-child h1\)\s*\{\s*padding-top: 3rem !important;/
  );
  assert.match(
    styles,
    /:is\(main, div\)\.container > :first-child:has\(h1\)\s*\{\s*margin-block-start: 0 !important;/
  );
});
