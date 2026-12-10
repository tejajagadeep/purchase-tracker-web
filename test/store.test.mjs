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
Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  configurable: true,
  writable: true,
});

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
  store.categoryRenames = {};
  store.removedDefaultCategories = [];
  store.unknownRootFields = {};
  store.hasPendingWrite = false;
  store.lastSyncedSha = null;
  store.lastSyncedSnapshot = null;
  Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  configurable: true,
  writable: true,
});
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
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
      writable: true,
    });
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
    Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  configurable: true,
  writable: true,
});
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

  it('handles rename chain A->B->C, rename back A->B->A without cycle, all-group item updates, and default reload suppression', () => {
    store.applyRawData({
      groups: [
        { id: 'g1', name: 'Trip', isTemplate: false },
        { id: 'tpl1', name: 'Template', isTemplate: true },
      ],
      items: [
        { id: 'i1', groupId: 'g1', name: 'Stove', plannedPrice: 50, category: 'Camping' },
        { id: 'i2', groupId: 'tpl1', name: 'Master Mat', plannedPrice: 30, category: 'Camping' },
        { id: 'i3', groupId: 'tpl1', name: 'Custom Item', plannedPrice: 10, category: 'CatA' },
      ],
      categories: ['CatA', 'Camping', 'Other'],
    });

    // Rename default Camping -> Outdoors and verify reload does not bring Camping back
    store.renameCategory('Camping', 'Outdoors');
    assert.equal(store.categoryRenames.Camping, 'Outdoors');
    assert.equal(store.removedDefaultCategories.includes('Camping'), true);
    assert.equal(store.items.find((i) => i.id === 'i1').category, 'Outdoors');
    assert.equal(store.items.find((i) => i.id === 'i2').category, 'Outdoors');

    const cachedSnapshot = store.buildExportObject();
    store.applyRawData(cachedSnapshot, { saveCache: true, replaceIcons: true });
    assert.equal(store.categories.includes('Camping'), false);
    assert.equal(store.categories.includes('Outdoors'), true);

    // Rename chain A -> B -> C
    store.renameCategory('CatA', 'CatB');
    store.renameCategory('CatB', 'CatC');
    assert.equal(store.categoryRenames.CatA, 'CatC');
    assert.equal(store.categoryRenames.CatB, 'CatC');
    assert.equal(store.items.find((i) => i.id === 'i3').category, 'CatC');

    // Rename back C -> CatA (no cycle, CatA key deleted)
    store.renameCategory('CatC', 'CatA');
    assert.equal('CatA' in store.categoryRenames, false);
    assert.equal(store.categoryRenames.CatB, 'CatA');
    assert.equal(store.categoryRenames.CatC, 'CatA');
    assert.equal(store.items.find((i) => i.id === 'i3').category, 'CatA');
  });

  it('re-creating a previously renamed category keeps moved custom icon on renamed target and clears tracking for re-created name', () => {
    store.applyRawData({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false }],
      categories: ['Camping', 'Other'],
      customCategoryIcons: { Camping: 'flight' },
      items: [],
    });

    store.renameCategory('Camping', 'Wild Camping');
    assert.equal(store.customIcons['Wild Camping'], 'flight');
    assert.equal('Camping' in store.customIcons, false);
    assert.equal(store.categoryRenames.Camping, 'Wild Camping');
    assert.equal(store.removedDefaultCategories.includes('Camping'), true);

    // Re-create Camping
    store.addCategory('Camping');
    assert.equal('Camping' in store.categoryRenames, false);
    assert.equal(store.removedDefaultCategories.includes('Camping'), false);
    assert.equal(store.categories.includes('Camping'), true);
    // Custom icon followed the rename to Wild Camping
    assert.equal(store.customIcons['Wild Camping'], 'flight');
    assert.equal('Camping' in store.customIcons, false);
  });

  it('delete category moves items in all groups + late CSV/JSON imports to fallback and loads old files unchanged', () => {
    store.applyRawData({
      groups: [
        { id: 'g1', name: 'Trip', isTemplate: false },
        { id: 'tpl1', name: 'Template', isTemplate: true },
      ],
      items: [
        { id: 'i1', groupId: 'g1', name: 'Ticket', plannedPrice: 100, category: 'Entertainment' },
        { id: 'i2', groupId: 'tpl1', name: 'Template Ticket', plannedPrice: 50, category: 'Entertainment' },
      ],
      categories: ['Entertainment', 'Other'],
    });

    store.deleteCategory('Entertainment', 'Other');
    assert.equal(store.categoryRenames.Entertainment, 'Other');
    assert.equal(store.removedDefaultCategories.includes('Entertainment'), true);
    assert.equal(store.items.find((i) => i.id === 'i1').category, 'Other');
    assert.equal(store.items.find((i) => i.id === 'i2').category, 'Other');

    // CSV import in merge mode carrying deleted category normalizes to fallback
    const csv = 'Item Name,Category,Planned Price\r\nPodcast,Entertainment,25\r\n';
    assert.equal(store.importFromCsv(csv, { merge: true }), true);
    const csvItem = store.items.find((i) => i.name === 'Podcast');
    assert.equal(csvItem.category, 'Other');
    assert.equal(store.categories.includes('Entertainment'), false);

    // Legacy file without new fields loads unchanged
    const restored = store.restoreFromRawJson(
      JSON.stringify({
        app: 'Purchase Tracker',
        version: '2.3.0',
        groups: [{ id: 'g_old', name: 'Old Trip', isTemplate: false }],
        subGroups: [],
        categories: ['Camping', 'Other'],
        items: [{ id: 'i_old', groupId: 'g_old', name: 'Legacy Tent', plannedPrice: 99, category: 'Camping' }],
      }),
      { merge: false }
    );
    assert.equal(restored, true);
    assert.deepEqual(store.categoryRenames, {});
    assert.deepEqual(store.removedDefaultCategories, []);
    assert.equal(store.items.find((i) => i.id === 'i_old').category, 'Camping');
  });

  it('updates base snapshot and SHA after each merge so repeated remote changes on the same field are preserved', async () => {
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
        { id: 'i2', groupId: 'g1', name: 'Helmet v1', quantity: 1, plannedPrice: 2000, category: 'Other' },
      ],
    };

    const remoteV2 = {
      ...base,
      currencySymbol: '$',
      items: [
        base.items[0],
        { id: 'i2', groupId: 'g1', name: 'Helmet v2', quantity: 1, plannedPrice: 2000, category: 'Other' },
      ],
    };

    const remoteV3 = {
      ...base,
      currencySymbol: '€',
      items: [
        base.items[0],
        { id: 'i2', groupId: 'g1', name: 'Helmet v3', quantity: 1, plannedPrice: 2000, category: 'Other' },
      ],
    };

    store.saveAuth({ owner: 'u', repo: 'r', token: 't' });
    store.applyRawData(base, { saveCache: true, replaceIcons: true });
    store._saveLastSyncedState('sha_1', base);

    // Local has a pending edit on i1 only
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
      writable: true,
    });
    store.upsertItem({
      id: 'i1',
      groupId: 'g1',
      name: 'Jacket',
      quantity: 1,
      plannedPrice: 1200,
      category: 'Other',
    });
    assert.equal(store.hasPendingWrite, true);

    // Reconnect: pullFromGitHub sees remoteV2 (sha_2), merges -> flushToGitHub PUT with sha_2 hits 409 because remote advanced to remoteV3 (sha_3)
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
      writable: true,
    });

    let getCount = 0;
    let putCount = 0;
    const putShas = [];
    let finalPushed = null;

    globalThis.fetch = async (url, init = {}) => {
      const method = init.method || 'GET';
      if (method === 'GET') {
        getCount++;
        if (getCount === 1) {
          return encodeContentsResponse(remoteV2, 'sha_2');
        }
        return encodeContentsResponse(remoteV3, 'sha_3');
      }
      putCount++;
      const reqBody = JSON.parse(init.body);
      putShas.push(reqBody.sha);
      if (putCount === 1) {
        // Check that pullFromGitHub updated base snapshot to remoteV2 before flush
        assert.equal(store.lastSyncedSnapshot.currencySymbol, '$');
        assert.equal(store.lastSyncedSha, 'sha_2');
        return new Response(JSON.stringify({ message: 'conflict' }), { status: 409 });
      }
      finalPushed = JSON.parse(Buffer.from(reqBody.content, 'base64').toString('utf8'));
      return new Response(
        JSON.stringify({ content: { sha: 'sha_4' }, commit: { sha: 'c4' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const ok = await store.pullFromGitHub({ silent: true });
    assert.equal(ok, true);
    assert.deepEqual(putShas, ['sha_2', 'sha_3']);
    assert.ok(finalPushed);
    assert.equal(finalPushed.currencySymbol, '€');
    assert.equal(finalPushed.items.find((i) => i.id === 'i1').plannedPrice, 1200);
    assert.equal(finalPushed.items.find((i) => i.id === 'i2').name, 'Helmet v3');
    assert.equal(store.lastSyncedSha, 'sha_4');
    assert.equal(store.hasPendingWrite, false);
  });
});
