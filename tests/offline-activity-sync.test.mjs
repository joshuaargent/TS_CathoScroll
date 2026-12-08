import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/offline/activity-sync.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { OfflineActivitySync } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

function operation(sequence, operationId) {
  return {
    operationId,
    userId: 'alice',
    deviceId: 'device',
    sequence,
    acknowledgedSequence: '0',
    topicId: `topic-${operationId}`,
    kind: 'like',
    value: true,
    completedAt: null,
  };
}

function storeFixture(initialOperations) {
  const queue = initialOperations.map((item) => ({ ...item }));
  let acknowledged = '0';
  return {
    queue,
    store: {
      async isBootstrapped() { return true; },
      async cursor() { return '0'; },
      async nextOperations(_userId, limit) {
        return queue.slice(0, limit).map((item) => ({ ...item, acknowledgedSequence: acknowledged }));
      },
      async acknowledge(userId, operationId, _revision, value) {
        const current = queue[0];
        assert.equal(current?.operationId, operationId);
        assert.equal(userId, 'alice');
        assert.equal(value, true);
        acknowledged = current.sequence;
        queue.shift();
      },
      async rejectUnavailableTopic() { throw new Error('Unexpected rejection'); },
    },
  };
}

test('falls back to ordered single-operation sends when another account created a sequence gap', async () => {
  const fixture = storeFixture([operation('10', 'first'), operation('12', 'second')]);
  const singleCalls = [];
  const batchCalls = [];
  const sync = new OfflineActivitySync(
    fixture.store,
    async (item) => {
      singleCalls.push({ sequence: item.sequence, acknowledgedSequence: item.acknowledgedSequence });
      return { operationId: item.operationId, userId: item.userId, revision: String(singleCalls.length), value: true, completedAt: null };
    },
    async (items) => {
      batchCalls.push(items.map((item) => item.sequence));
      return items.map((item, index) => ({ operationId: item.operationId, userId: item.userId, revision: String(index + 1), value: true, completedAt: null }));
    }
  );

  assert.deepEqual(await sync.push('alice'), { sent: 2, deferred: false });
  assert.deepEqual(singleCalls, [
    { sequence: '10', acknowledgedSequence: '0' },
    { sequence: '12', acknowledgedSequence: '10' },
  ]);
  assert.deepEqual(batchCalls, []);
  assert.deepEqual(fixture.queue, []);
});

test('keeps contiguous operations on the bounded batch transport', async () => {
  const fixture = storeFixture([operation('20', 'first'), operation('21', 'second')]);
  const singleCalls = [];
  const batchCalls = [];
  const sync = new OfflineActivitySync(
    fixture.store,
    async (item) => { singleCalls.push(item.sequence); throw new Error('Unexpected single send'); },
    async (items) => {
      batchCalls.push(items.map((item) => item.sequence));
      return items.map((item, index) => ({ operationId: item.operationId, userId: item.userId, revision: String(index + 1), value: true, completedAt: null }));
    }
  );

  assert.deepEqual(await sync.push('alice'), { sent: 2, deferred: false });
  assert.deepEqual(batchCalls, [['20', '21']]);
  assert.deepEqual(singleCalls, []);
});

test('rejects oversized server activity pages before applying them', async () => {
  const fixture = storeFixture([]);
  const sync = new OfflineActivitySync(fixture.store, async () => { throw new Error('Unexpected send'); });
  const changes = Array.from({ length: 501 }, (_, index) => ({
    topicId: `topic-${index}`, kind: 'like', value: true, revision: String(index + 1), completedAt: null,
  }));
  await assert.rejects(sync.pull('alice', async () => ({ userId: 'alice', changes, hasMore: false })), /invalid offline activity page/i);
});
