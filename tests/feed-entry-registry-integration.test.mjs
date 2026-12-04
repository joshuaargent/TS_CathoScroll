import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [core, registry, cursor, placementRegistry, entryMap] = await Promise.all([
  readFile(new URL('../src/components/topic/TopicFeedCore.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/components/topic/feed-card-registry.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/feed-entry-cursor.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/feed-card-placement-registry.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/feed-entry-map.ts', import.meta.url), 'utf8'),
]);

test('feed core delegates every feed entry type to the registry instead of branching by card', () => {
  assert.match(core, /createFeedCardRegistry\(feedCardRendererContext\)/);
  assert.match(core, /renderRegisteredFeedEntry\(activeMappedEntry, feedCardRenderers, feedCardRendererContext\)/);
  assert.doesNotMatch(core, /from ['"]\.\/TopCommentFeedCard['"]/);
  assert.doesNotMatch(core, /from ['"]\.\/SponsorFeedCard['"]/);
  assert.doesNotMatch(core, /from ['"]\.\/SponsorLoadingCard['"]/);
});

test('card renderer registrations own the component selection and receive shared navigation actions', () => {
  assert.match(registry, /registerFeedEntry<Extract<FeedEntry, \{ type: 'topic' \}>/);
  assert.match(registry, /registerFeedEntry<Extract<FeedEntry, \{ type: 'top-comments' \}>/);
  assert.match(registry, /registerFeedEntry<Extract<FeedEntry, \{ type: 'sponsor' \}>/);
  assert.match(registry, /onNext: context\.navigateNext/);
  assert.match(registry, /onPrevious: context\.navigatePrevious/);
  assert.match(registry, /invokeRegisteredFeedEntryAction/);
  assert.match(registry, /entry\.status === 'pending'/);
});

test('card enter and exit lifecycles are registered beside their renderers', () => {
  assert.match(registry, /onEnter: \(entry/);
  assert.match(registry, /onExit: \(entry/);
  assert.match(core, /invokeRegisteredFeedEntryLifecycle/);
  // The only remaining type-specific branch updates the persistent progress value;
  // card selection and enter/exit behaviour stay inside the registry.
  assert.match(core, /if \(entry\.type === 'top-comments'\) \{\s*setFeedProgress\(/);
  assert.doesNotMatch(core, /if \(entry\.type === 'sponsor'\)/);
});

test('feed navigation no longer has separate comment and sponsor traversal handlers', () => {
  assert.match(core, /const navigateFeedEntry = async/);
  assert.doesNotMatch(core, /handleSponsorNext|handleSponsorPrevious|handleTopCommentNext|handleTopCommentPrevious/);
  assert.doesNotMatch(core, /topCommentIsPreviousEntry|sponsorIsPreviousEntry|sponsorPreviousIsComment|pendingSponsorAfterComment/);
});

test('placement rules are registered separately from the generic sequence builder', () => {
  assert.match(entryMap, /createFeedCardPlacementRules\(/);
  assert.match(placementRegistry, /export function createFeedCardPlacementRules/);
  assert.match(placementRegistry, /DEFAULT_FEED_CARD_RULES/);
  assert.match(placementRegistry, /createEntry: \(topic\) =>/);
  assert.match(entryMap, /buildOrderedFeedSequence<Topic, FeedCardEntry>/);
});

test('one active entry key replaces separate comment and sponsor visibility state', () => {
  assert.match(core, /const \[activeFeedEntryKey, setActiveFeedEntryKeyState\]/);
  assert.doesNotMatch(core, /showTopCommentCard|showSponsorCard|setShowTopCommentCard|setShowSponsorCard/);
  assert.match(core, /getFeedEntryKey\(entry\) === activeFeedEntryKey/);
});

test('ordered cursor traversal is shared by feed navigation', () => {
  assert.match(core, /flattenFeedEntryMap\(feedEntryMapRef\.current\)/);
  assert.match(core, /getAdjacentFeedEntry\(entries, currentKey, direction\)/);
  assert.match(core, /invokeRegisteredFeedEntryLifecycle/);
  assert.match(core, /const navigateFeedEntry = async/);
  assert.match(core, /await activateFeedEntry\(adjacent\.entry, direction, entries\)/);
  assert.match(cursor, /export function getAdjacentFeedEntry/);
  assert.match(cursor, /export function reconcileFeedEntryCursor/);
});

test('interstitial-to-topic navigation activates the exact adjacent topic after reverse traversal', () => {
  const activation = core.match(/const activateFeedEntry = async \([\s\S]*?\n  const loadSponsorEntry = async/);
  assert.ok(activation, 'feed entry activation function must exist');
  assert.match(activation[0], /if \(entry\.type === 'topic'\)/);
  assert.match(activation[0], /setTopicIndex\(index\)/);
  assert.match(activation[0], /targetBoundaryIndex/);
  assert.match(core, /await activateFeedEntry\(adjacent\.entry, direction, entries\)/);
  const navigation = core.match(/const navigateFeedEntry = async[\s\S]*?\n  const nextTopic =/);
  assert.ok(navigation, 'single feed-entry navigation function must exist');
  assert.doesNotMatch(
    navigation[0],
    /if \(adjacent\.entry\.type === 'topic'\)[\s\S]*?advanceToNextTopic\(\)/,
    'an adjacent topic must not be reached by incrementing a potentially stale topic index'
  );
});
