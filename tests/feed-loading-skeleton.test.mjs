import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const skeleton = await readFile(new URL('src/components/topic/FeedLoadingSkeleton.tsx', root), 'utf8');
const renderer = await readFile(new URL('src/components/topic/FeedRenderer.tsx', root), 'utf8');
const baseCard = await readFile(new URL('src/components/topic/BaseFeedCard.tsx', root), 'utf8');
const progress = await readFile(new URL('src/components/topic/FeedProgress.tsx', root), 'utf8');
const home = await readFile(new URL('src/app/page.tsx', root), 'utf8');
const native = await readFile(new URL('native/main.tsx', root), 'utf8');
const nativeSkeletons = await readFile(new URL('native/skeletons.tsx', root), 'utf8');

test('home feed skeleton shares the live feed progress component and initial progress state', () => {
  assert.match(skeleton, /import \{ FeedProgress \} from '\.\/FeedProgress'/);
  assert.match(skeleton, /<FeedProgress current=\{0\} total=\{5\} \/>/);
  assert.match(progress, /bg-border h-1 w-full overflow-hidden rounded-full/);
  assert.match(progress, /bg-accent h-full transition-all duration-300/);
});

test('home feed skeleton mirrors the live feed viewport and card spacing', () => {
  assert.match(renderer, /shrink-0 px-6 pt-4/);
  assert.match(renderer, /relative min-h-0 flex-1/);
  assert.match(baseCard, /px-6 pt-3 pb-6 md:px-8 md:pt-4 md:pb-8/);
  assert.match(skeleton, /shrink-0 px-6 pt-4/);
  assert.match(skeleton, /px-6 pt-3 pb-6 md:px-8 md:pt-4 md:pb-8/);
  assert.match(skeleton, /max-w-2xl/);
  assert.match(skeleton, /flex min-h-0 flex-1 items-center justify-center/);
});

test('website and native app use the same shared feed skeleton inside the live feed viewport height', () => {
  assert.match(home, /<FeedLoadingSkeleton \/>/);
  assert.match(home, /h-\[calc\(100vh-4rem\)\] overflow-hidden/);
  assert.match(native, /import \{ FeedLoadingSkeleton \} from '\@\/components\/topic\/FeedLoadingSkeleton'/);
  assert.match(native, /<FeedLoadingSkeleton \/>/);
  assert.match(native, /h-\[calc\(100vh-4rem\)\] overflow-hidden/);
});
