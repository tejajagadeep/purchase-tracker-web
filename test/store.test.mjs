import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

// Install minimal browser globals before dynamically importing store.js
const storage = createMemoryStorage();
globalThis.localStorage = storage;
globalThis.window = {
  addEventListener: () => {},
  confirm: () => false,
};
globalThis.navigator = { onLine: true };

const { store } = await import('../js/store.js');
const { encodeUtf8Base64 } = await import('../js/githubStorage.js');

const originalFetch = globalThis.fetch;

function resetStoreState() {
  storage.clear();
  store.auth = null;
  store.groups = [];
  store.subGroups = [];
  store.items = [];
  store.customIcons = {};
  store.unknownRootFields = {};
  store.hasPendingWrite = false;
  store.lastSyncedSha = null;
  store.lastSyncedSnapshot = null;
  globalThis.navigator = { onLine: true };
}

function encodeContentsResponse(obj, sha) {
  const json = JSON.stringify(obj);
  return new Response(
    JSON.stringify({
      sha,
      size: Buffer.byteLength(json, 'utf8'),
      content: encodeUtf8Base64(json),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('AppStore offline persistence, startup recovery, and logout guard', () => {
  beforeEach(() => {
    resetStoreState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('persists pending write flag offline and merges + flushes on pullFromGitHub without losing local edits', async () => {
    const base = {
      app: 'Purchase Tracker',
      version: '2.3.6',
      exportedAt: '2026-10-01T10:00:00.000',
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false, createdAt: '2026-01-01T00:00:00.000' }],
      subGroups: [],
      categories: ['Other'],
      currencySymbol: '₹',
      items: [
        { id: 'i1', groupId: 'g1', name: 'Jacket', quantity: 1, plannedPrice: 1000, category: 'Other' },
      ],
    };

    const remoteUpdated = {
      ...base,
      items: [
        ...base.items,
        { id: 'i_remote', groupId: 'g1', name: 'Remote Tent', quantity: 1, plannedPrice: 3000, category: 'Other' },
      ],
    };

    store.saveAuth({ owner: 'u', repo: 'r', token: 't' });
    store.applyRawData(base, { saveCache: true, replaceIcons: true });
    store._saveLastSyncedState('sha_1', base);

    // Go offline and make an edit
    globalThis.navigator = { onLine: false };
    store.upsertItem({
      id: 'i_offline',
      groupId: 'g1',
      name: 'Offline Gloves',
      quantity: 1,
      plannedPrice: 800,
      category: 'Other',
    });

    assert.equal(store.hasPendingWrite, true);
    assert.equal(storage.getItem('pt_pending_write_v1'), 'true');

    // Simulate reload: restore flag & cache from localStorage
    store._hasPendingWrite = store._loadPendingWriteFlag();
    assert.equal(store.hasPendingWrite, true);
    assert.equal(store.loadFromCache(), true);

    // Come back online and run pullFromGitHub (startup recovery)
    globalThis.navigator = { onLine: true };
    let pushedBody = null;
    globalThis.fetch = async (url, init = {}) => {
      const method = init.method || 'GET';
      if (method === 'GET') {
        return encodeContentsResponse(remoteUpdated, 'sha_2');
      }
      const reqBody = JSON.parse(init.body);
      assert.equal(reqBody.sha, 'sha_2');
      pushedBody = JSON.parse(Buffer.from(reqBody.content, 'base64').toString('utf8'));
      return new Response(
        JSON.stringify({ content: { sha: 'sha_3' }, commit: { sha: 'c3' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const ok = await store.pullFromGitHub({ silent: true });
    assert.equal(ok, true);
    assert.equal(store.hasPendingWrite, false);
    assert.equal(storage.getItem('pt_pending_write_v1'), null);
    assert.ok(pushedBody);
    assert.deepEqual(
      pushedBody.items.map((i) => i.id),
      ['i1', 'i_offline', 'i_remote']
    );
    assert.deepEqual(
      store.items.map((i) => i.id),
      ['i1', 'i_offline', 'i_remote']
    );
  });

  it('requires confirmation before logout clears localStorage when unsynced changes exist', () => {
    store.saveAuth({ owner: 'u', repo: 'r', token: 't' });
    store.hasPendingWrite = true;
    storage.setItem('pt_cached_data_v1', '{"keep":true}');

    // Unconfirmed logout must be blocked and preserve pending data
    const blocked = store.logout();
    assert.equal(blocked, false);
    assert.ok(store.auth);
    assert.equal(storage.getItem('pt_pending_write_v1'), 'true');
    assert.equal(storage.getItem('pt_cached_data_v1'), '{"keep":true}');

    // Confirmed logout clears everything
    const allowed = store.logout({ confirmed: true });
    assert.equal(allowed, true);
    assert.equal(store.auth, null);
    assert.equal(storage.getItem('pt_pending_write_v1'), null);
    assert.equal(storage.getItem('pt_cached_data_v1'), null);
  });
});
