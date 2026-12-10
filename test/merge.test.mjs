import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  areSnapshotsEqualIgnoringExportedAt,
  deepEqualJson,
  normalizeCategories,
  threeWayMerge,
} from '../js/merge.js';

function makeSnapshot({
  groups = [],
  subGroups = [],
  items = [],
  categories = ['Food & Dining', 'Riding Gear', 'Other'],
  currencySymbol = '₹',
  customCategoryIcons,
  extra = {},
} = {}) {
  return {
    app: 'Purchase Tracker',
    version: '2.3.6',
    exportedAt: '2026-10-01T10:00:00.000',
    groups,
    subGroups,
    categories,
    ...(customCategoryIcons ? { customCategoryIcons } : {}),
    currencySymbol,
    items,
    ...extra,
  };
}

describe('threeWayMerge', () => {
  it('keeps local-only modification and remote-only modification across entities', () => {
    const base = makeSnapshot({
      groups: [
        { id: 'g1', name: 'Trip', isTemplate: false, isPinned: false, createdAt: '2026-01-01T00:00:00.000' },
      ],
      subGroups: [
        { id: 'sg1', groupId: 'g1', name: 'Oct', isPinned: false, createdAt: '2026-01-01T00:00:00.000' },
      ],
      items: [
        { id: 'i1', groupId: 'g1', subGroupId: 'sg1', name: 'Jacket', plannedPrice: 5000, category: 'Riding Gear' },
        { id: 'i2', groupId: 'g1', subGroupId: 'sg1', name: 'Helmet', plannedPrice: 3000, category: 'Riding Gear' },
      ],
    });

    const local = makeSnapshot({
      groups: [
        { id: 'g1', name: 'Trip Renamed Locally', isTemplate: false, isPinned: true, createdAt: '2026-01-01T00:00:00.000' },
      ],
      subGroups: [
        { id: 'sg1', groupId: 'g1', name: 'Oct', isPinned: false, createdAt: '2026-01-01T00:00:00.000' },
      ],
      items: [
        { id: 'i1', groupId: 'g1', subGroupId: 'sg1', name: 'Jacket', plannedPrice: 5500, category: 'Riding Gear' },
        { id: 'i2', groupId: 'g1', subGroupId: 'sg1', name: 'Helmet', plannedPrice: 3000, category: 'Riding Gear' },
      ],
    });

    const remote = makeSnapshot({
      groups: [
        { id: 'g1', name: 'Trip', isTemplate: false, isPinned: false, createdAt: '2026-01-01T00:00:00.000' },
      ],
      subGroups: [
        { id: 'sg1', groupId: 'g1', name: 'October', isPinned: true, createdAt: '2026-01-01T00:00:00.000' },
      ],
      items: [
        { id: 'i1', groupId: 'g1', subGroupId: 'sg1', name: 'Jacket', plannedPrice: 5000, category: 'Riding Gear' },
        { id: 'i2', groupId: 'g1', subGroupId: 'sg1', name: 'Helmet', plannedPrice: 3500, isCompleted: true, category: 'Riding Gear' },
      ],
    });

    const merged = threeWayMerge(base, local, remote);
    assert.equal(merged.groups[0].name, 'Trip Renamed Locally');
    assert.equal(merged.groups[0].isPinned, true);
    assert.equal(merged.subGroups[0].name, 'October');
    assert.equal(merged.subGroups[0].isPinned, true);
    assert.equal(merged.items.find((i) => i.id === 'i1').plannedPrice, 5500);
    assert.equal(merged.items.find((i) => i.id === 'i2').plannedPrice, 3500);
    assert.equal(merged.items.find((i) => i.id === 'i2').isCompleted, true);
  });

  it('prefers local version on conflicting modifications to the same entity', () => {
    const base = makeSnapshot({
      items: [{ id: 'i1', groupId: 'g1', name: 'Coffee', plannedPrice: 20, category: 'Food & Dining' }],
    });
    const local = makeSnapshot({
      items: [{ id: 'i1', groupId: 'g1', name: 'Coffee Local', plannedPrice: 25, category: 'Food & Dining' }],
    });
    const remote = makeSnapshot({
      items: [{ id: 'i1', groupId: 'g1', name: 'Coffee Remote', plannedPrice: 30, category: 'Food & Dining' }],
    });

    const merged = threeWayMerge(base, local, remote);
    assert.equal(merged.items.length, 1);
    assert.equal(merged.items[0].name, 'Coffee Local');
    assert.equal(merged.items[0].plannedPrice, 25);
  });

  it('deletes entity when deleted on one side and unmodified on the other', () => {
    const base = makeSnapshot({
      items: [
        { id: 'i1', groupId: 'g1', name: 'Del Local', plannedPrice: 10, category: 'Other' },
        { id: 'i2', groupId: 'g1', name: 'Del Remote', plannedPrice: 20, category: 'Other' },
      ],
    });
    const local = makeSnapshot({
      items: [
        { id: 'i2', groupId: 'g1', name: 'Del Remote', plannedPrice: 20, category: 'Other' },
      ],
    });
    const remote = makeSnapshot({
      items: [
        { id: 'i1', groupId: 'g1', name: 'Del Local', plannedPrice: 10, category: 'Other' },
      ],
    });

    const merged = threeWayMerge(base, local, remote);
    assert.deepEqual(merged.items, []);
  });

  it('preserves modified entity when deleted on the other side', () => {
    const base = makeSnapshot({
      items: [
        { id: 'i1', groupId: 'g1', name: 'Local Modified', plannedPrice: 10, category: 'Other' },
        { id: 'i2', groupId: 'g1', name: 'Remote Modified', plannedPrice: 20, category: 'Other' },
      ],
    });
    const local = makeSnapshot({
      // i1 modified, i2 deleted
      items: [
        { id: 'i1', groupId: 'g1', name: 'Local Modified!', plannedPrice: 15, category: 'Other' },
      ],
    });
    const remote = makeSnapshot({
      // i1 deleted, i2 modified
      items: [
        { id: 'i2', groupId: 'g1', name: 'Remote Modified!', plannedPrice: 25, category: 'Other' },
      ],
    });

    const merged = threeWayMerge(base, local, remote);
    assert.deepEqual(merged.items.map((i) => i.id), ['i1', 'i2']);
    assert.equal(merged.items[0].name, 'Local Modified!');
    assert.equal(merged.items[1].name, 'Remote Modified!');
  });

  it('keeps additions from both sides and matches by id rather than name', () => {
    const base = makeSnapshot({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
    });
    const local = makeSnapshot({
      groups: [
        { id: 'g1', name: 'Trip Renamed', isTemplate: false, isPinned: false },
        { id: 'g_loc', name: 'Shared Name', isTemplate: false, isPinned: false },
      ],
    });
    const remote = makeSnapshot({
      groups: [
        { id: 'g1', name: 'Trip', isTemplate: false, isPinned: false },
        { id: 'g_rem', name: 'Shared Name', isTemplate: false, isPinned: false },
      ],
    });

    const merged = threeWayMerge(base, local, remote);
    assert.deepEqual(merged.groups.map((g) => g.id), ['g1', 'g_loc', 'g_rem']);
    assert.equal(merged.groups[0].name, 'Trip Renamed');
  });

  it('merges categories as union, removes one-sided deletions, retains item-referenced categories, and deduplicates', () => {
    const base = makeSnapshot({
      categories: ['A', 'B', 'C', 'Other'],
      items: [],
    });
    const local = makeSnapshot({
      // deleted B, added LocalCat
      categories: ['A', 'C', 'LocalCat', 'Other'],
      items: [],
    });
    const remote = makeSnapshot({
      // deleted C, added RemoteCat, duplicate A
      categories: ['A', 'A', 'B', 'RemoteCat', 'Other'],
      items: [],
    });

    const merged = threeWayMerge(base, local, remote);
    assert.deepEqual(merged.categories, ['A', 'LocalCat', 'RemoteCat', 'Other']);

    // If remote adds an item using deleted category B, retain B
    const remoteWithItem = makeSnapshot({
      categories: ['A', 'B', 'RemoteCat', 'Other'],
      items: [{ id: 'i_new', groupId: 'g1', name: 'New', plannedPrice: 10, category: 'B' }],
    });
    const mergedRetained = threeWayMerge(base, local, remoteWithItem);
    assert.deepEqual(mergedRetained.categories, ['A', 'B', 'LocalCat', 'RemoteCat', 'Other']);
  });

  it('merges scalar fields currencySymbol, customCategoryIcons, and unknown root fields with local preference on conflict', () => {
    const base = makeSnapshot({
      currencySymbol: '₹',
      customCategoryIcons: { Camping: 'other_houses' },
      extra: { flagA: 1, flagB: 'base', flagDel: true },
    });

    // Remote-only changes
    const localUnchanged = makeSnapshot({
      currencySymbol: '₹',
      customCategoryIcons: { Camping: 'other_houses' },
      extra: { flagA: 1, flagB: 'base', flagDel: true },
    });
    const remoteChanged = makeSnapshot({
      currencySymbol: '$',
      customCategoryIcons: { Camping: 'flight' },
      extra: { flagA: 1, flagB: 'remote', flagNew: 'hi' },
    });

    const resRemote = threeWayMerge(base, localUnchanged, remoteChanged);
    assert.equal(resRemote.currencySymbol, '$');
    assert.deepEqual(resRemote.customCategoryIcons, { Camping: 'flight' });
    assert.equal(resRemote.flagB, 'remote');
    assert.equal(resRemote.flagNew, 'hi');
    assert.equal('flagDel' in resRemote, false);

    // Conflicting scalar changes -> prefer local
    const localChanged = makeSnapshot({
      currencySymbol: '€',
      customCategoryIcons: { Camping: 'build' },
      extra: { flagA: 1, flagB: 'local', flagDel: true },
    });
    const resConflict = threeWayMerge(base, localChanged, remoteChanged);
    assert.equal(resConflict.currencySymbol, '€');
    assert.deepEqual(resConflict.customCategoryIcons, { Camping: 'build' });
    assert.equal(resConflict.flagB, 'local');
  });

  it('ignores exportedAt in snapshot equality comparison', () => {
    const a = makeSnapshot({ groups: [{ id: 'g1', name: 'Trip' }] });
    const b = { ...makeSnapshot({ groups: [{ id: 'g1', name: 'Trip' }] }), exportedAt: '2026-12-10T12:00:00.000' };
    assert.equal(areSnapshotsEqualIgnoringExportedAt(a, b), true);

    const c = makeSnapshot({ groups: [{ id: 'g1', name: 'Trip Edited' }] });
    assert.equal(areSnapshotsEqualIgnoringExportedAt(a, c), false);
  });

  it('rename on device A merges with item edited on device B carrying old category without re-adding old name', () => {
    const base = makeSnapshot({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
      categories: ['Camping', 'Riding Gear', 'Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Tent', plannedPrice: 100, category: 'Camping' }],
    });

    const localA = makeSnapshot({
      groups: base.groups,
      categories: ['Riding Gear', 'Wilderness', 'Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Tent', plannedPrice: 100, category: 'Wilderness' }],
      extra: {
        categoryRenames: { Camping: 'Wilderness' },
        removedDefaultCategories: ['Camping'],
      },
    });

    const remoteB = makeSnapshot({
      groups: base.groups,
      categories: ['Camping', 'Riding Gear', 'Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Tent', plannedPrice: 150, category: 'Camping', notes: 'B edit' }],
    });

    // Simulate B modified i1 while A renamed Camping -> Wilderness (plus remote item edit on B)
    const remoteBWithNewItem = makeSnapshot({
      groups: base.groups,
      categories: ['Camping', 'Riding Gear', 'Other'],
      items: [
        ...remoteB.items,
        { id: 'i2', groupId: 'g1', name: 'Sleeping Bag', plannedPrice: 80, category: 'Camping' },
      ],
    });

    const merged = threeWayMerge(base, localA, remoteBWithNewItem);
    assert.equal(merged.items.find((i) => i.id === 'i1').category, 'Wilderness');
    assert.equal(merged.items.find((i) => i.id === 'i2').category, 'Wilderness');
    assert.equal(merged.categories.includes('Wilderness'), true);
    assert.equal(merged.categories.includes('Camping'), false);
    assert.deepEqual(merged.categoryRenames, { Camping: 'Wilderness' });
  });

  it('resolves rename chains A -> B -> C and protects against cycles in normalizeCategories', () => {
    const chained = makeSnapshot({
      categories: ['CatA', 'CatB', 'CatC', 'Other'],
      items: [
        { id: 'i1', groupId: 'g1', name: 'Item1', plannedPrice: 10, category: 'CatA' },
        { id: 'i2', groupId: 'g1', name: 'Item2', plannedPrice: 20, category: 'CatB' },
      ],
      extra: {
        categoryRenames: { CatA: 'CatB', CatB: 'CatC' },
      },
    });

    const normalized = normalizeCategories(chained);
    assert.equal(normalized.items.find((i) => i.id === 'i1').category, 'CatC');
    assert.equal(normalized.items.find((i) => i.id === 'i2').category, 'CatC');
    assert.deepEqual(normalized.categoryRenames, { CatA: 'CatC', CatB: 'CatC' });
    assert.equal(normalized.categories.includes('CatA'), false);
    assert.equal(normalized.categories.includes('CatB'), false);
    assert.equal(normalized.categories.includes('CatC'), true);

    // Direct cycle + entry leading into cycle: drop all involved keys & idempotent
    const cyclic = makeSnapshot({
      categories: ['Alpha', 'Beta', 'Gamma', 'Other'],
      items: [
        { id: 'P', groupId: 'g1', name: 'Item P', plannedPrice: 10, category: 'Alpha' },
        { id: 'Q', groupId: 'g1', name: 'Item Q', plannedPrice: 20, category: 'Beta' },
        { id: 'R', groupId: 'g1', name: 'Item R', plannedPrice: 30, category: 'Gamma' },
      ],
      extra: {
        categoryRenames: { Alpha: 'Beta', Beta: 'Alpha', Gamma: 'Alpha' },
      },
    });
    const cycleResult = normalizeCategories(cyclic);
    assert.equal(cycleResult.items.find((i) => i.id === 'P').category, 'Alpha');
    assert.equal(cycleResult.items.find((i) => i.id === 'Q').category, 'Beta');
    assert.equal(cycleResult.items.find((i) => i.id === 'R').category, 'Gamma');
    assert.equal('categoryRenames' in cycleResult, false);
    assert.equal(deepEqualJson(normalizeCategories(cycleResult), cycleResult), true);

    // General idempotence for chain & delete fixtures
    assert.equal(deepEqualJson(normalizeCategories(normalized), normalized), true);
    const deleteFixture = makeSnapshot({
      categories: ['Entertainment', 'Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Movie', plannedPrice: 20, category: 'Entertainment' }],
      extra: {
        categoryRenames: { Entertainment: 'Other' },
        removedDefaultCategories: ['Entertainment'],
      },
    });
    const delOnce = normalizeCategories(deleteFixture);
    assert.equal(deepEqualJson(normalizeCategories(delOnce), delOnce), true);
  });

  it('does not treat a rename-only change as an item edit in either merge direction while preserving real conflicts', () => {
    const base = makeSnapshot({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
      categories: ['Camping', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'Tent', plannedPrice: 100, category: 'Camping' }],
    });

    const deviceA = makeSnapshot({
      groups: base.groups,
      categories: ['Hiking', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'Tent', plannedPrice: 100, category: 'Hiking' }],
      extra: {
        categoryRenames: { Camping: 'Hiking' },
        removedDefaultCategories: ['Camping'],
      },
    });

    const deviceB = makeSnapshot({
      groups: base.groups,
      categories: ['Camping', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'Tent', plannedPrice: 250, category: 'Camping' }],
    });

    const mergeAB = threeWayMerge(base, deviceA, deviceB);
    const itemAB = mergeAB.items.find((i) => i.id === 'X');
    assert.equal(itemAB.category, 'Hiking');
    assert.equal(itemAB.plannedPrice, 250);
    assert.equal(mergeAB.categories.includes('Camping'), false);
    assert.equal(mergeAB.categories.includes('Hiking'), true);

    const mergeBA = threeWayMerge(base, deviceB, deviceA);
    const itemBA = mergeBA.items.find((i) => i.id === 'X');
    assert.equal(itemBA.category, 'Hiking');
    assert.equal(itemBA.plannedPrice, 250);
    assert.equal(mergeBA.categories.includes('Camping'), false);
    assert.equal(mergeBA.categories.includes('Hiking'), true);

    // Real conflicting edit (both sides change price) still prefers local
    const deviceAConflict = makeSnapshot({
      groups: base.groups,
      categories: ['Hiking', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'Tent', plannedPrice: 180, category: 'Hiking' }],
      extra: {
        categoryRenames: { Camping: 'Hiking' },
        removedDefaultCategories: ['Camping'],
      },
    });
    const mergeConflict = threeWayMerge(base, deviceAConflict, deviceB);
    const itemConflict = mergeConflict.items.find((i) => i.id === 'X');
    assert.equal(itemConflict.category, 'Hiking');
    assert.equal(itemConflict.plannedPrice, 180);
  });

  it('converges conflicting same-key category renames cleanly to local winner without leaving remote duplicate or reverting items', () => {
    const base = makeSnapshot({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
      categories: ['Camera / Electronics', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'GoPro', plannedPrice: 500, category: 'Camera / Electronics' }],
    });

    const localMobile = makeSnapshot({
      groups: base.groups,
      categories: ['Camera', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'GoPro', plannedPrice: 500, category: 'Camera' }],
      extra: {
        categoryRenames: { 'Camera / Electronics': 'Camera' },
        removedDefaultCategories: ['Camera / Electronics'],
      },
    });

    // Remote Web renamed the same key to Electronics and also edited item X price
    const remoteWeb = makeSnapshot({
      groups: base.groups,
      categories: ['Electronics', 'Other'],
      items: [{ id: 'X', groupId: 'g1', name: 'GoPro', plannedPrice: 650, category: 'Electronics' }],
      extra: {
        categoryRenames: { 'Camera / Electronics': 'Electronics' },
        removedDefaultCategories: ['Camera / Electronics'],
      },
    });

    const merged = threeWayMerge(base, localMobile, remoteWeb);
    const itemX = merged.items.find((i) => i.id === 'X');
    assert.equal(itemX.category, 'Camera');
    assert.equal(itemX.plannedPrice, 650);
    assert.equal(merged.categories.includes('Camera'), true);
    assert.equal(merged.categories.includes('Electronics'), false);
    assert.equal(merged.categories.includes('Camera / Electronics'), false);
    assert.deepEqual(merged.categoryRenames, {
      'Camera / Electronics': 'Camera',
      Electronics: 'Camera',
    });

    // If remote target already existed in base, preserve that pre-existing category
    const baseWithElectronics = makeSnapshot({
      groups: base.groups,
      categories: ['Camera / Electronics', 'Electronics', 'Other'],
      items: [
        { id: 'X', groupId: 'g1', name: 'GoPro', plannedPrice: 500, category: 'Camera / Electronics' },
        { id: 'Y', groupId: 'g1', name: 'Charger', plannedPrice: 50, category: 'Electronics' },
      ],
    });
    const localWithElectronics = {
      ...localMobile,
      categories: ['Camera', 'Electronics', 'Other'],
      items: [
        ...localMobile.items,
        { id: 'Y', groupId: 'g1', name: 'Charger', plannedPrice: 50, category: 'Electronics' },
      ],
    };
    const mergedExisting = threeWayMerge(baseWithElectronics, localWithElectronics, {
      ...remoteWeb,
      items: [
        ...remoteWeb.items,
        { id: 'Y', groupId: 'g1', name: 'Charger', plannedPrice: 50, category: 'Electronics' },
      ],
    });
    assert.equal(mergedExisting.categories.includes('Electronics'), true);
    assert.equal(mergedExisting.items.find((i) => i.id === 'Y').category, 'Electronics');
  });

  it('moves late-arriving items from deleted category to fallback during three-way merge', () => {
    const base = makeSnapshot({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
      categories: ['Entertainment', 'Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Movie', plannedPrice: 20, category: 'Entertainment' }],
    });

    const localDeleted = makeSnapshot({
      groups: base.groups,
      categories: ['Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Movie', plannedPrice: 20, category: 'Other' }],
      extra: {
        categoryRenames: { Entertainment: 'Other' },
        removedDefaultCategories: ['Entertainment'],
      },
    });

    const remoteLateItem = makeSnapshot({
      groups: base.groups,
      categories: ['Entertainment', 'Other'],
      items: [
        ...base.items,
        { id: 'i_late', groupId: 'g1', name: 'Concert', plannedPrice: 50, category: 'Entertainment' },
      ],
    });

    const merged = threeWayMerge(base, localDeleted, remoteLateItem);
    assert.equal(merged.items.find((i) => i.id === 'i_late').category, 'Other');
    assert.equal(merged.categories.includes('Entertainment'), false);
  });

  it('loads old snapshot without categoryRenames or removedDefaultCategories unchanged', () => {
    const legacy = makeSnapshot({
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
      categories: ['Camping', 'Other'],
      items: [{ id: 'i1', groupId: 'g1', name: 'Tent', plannedPrice: 100, category: 'Camping' }],
    });

    const normalized = normalizeCategories(legacy);
    assert.equal('categoryRenames' in normalized, false);
    assert.equal('removedDefaultCategories' in normalized, false);
    assert.equal(normalized.items[0].category, 'Camping');
    assert.deepEqual(normalized.categories, ['Camping', 'Other']);
  });

  it('enforces referential integrity cleanup for orphaned subgroups and items while keeping valid entities untouched', () => {
    const base = makeSnapshot({
      groups: [
        { id: 'bike_touring', name: 'Main Purchase Group', isTemplate: false, isPinned: false },
        { id: 'g_del', name: 'Deleted Group', isTemplate: false, isPinned: false },
        { id: 'g_valid', name: 'Valid Group', isTemplate: false, isPinned: false },
      ],
      subGroups: [
        { id: 'sg_orphan_parent', groupId: 'g_del', name: 'Orphan SG', isPinned: false },
        { id: 'sg_del', groupId: 'g_valid', name: 'Deleted SG', isPinned: false },
        { id: 'sg_valid', groupId: 'g_valid', name: 'Valid SG', isPinned: false },
      ],
      items: [
        { id: 'i_valid', groupId: 'g_valid', subGroupId: 'sg_valid', name: 'Valid Item', plannedPrice: 100, category: 'Other' },
      ],
    });

    // Local adds an item to g_del (and keeps sg_del by adding item under sg_del), while remote deletes g_del & sg_del
    const local = makeSnapshot({
      groups: base.groups,
      subGroups: base.subGroups,
      items: [
        ...base.items,
        { id: 'i_orphan_group', groupId: 'g_del', subGroupId: 'sg_orphan_parent', name: 'Orphan Group Item', plannedPrice: 200, category: 'Other' },
        { id: 'i_orphan_sg', groupId: 'g_valid', subGroupId: 'sg_del', name: 'Orphan SG Item', plannedPrice: 300, category: 'Other' },
      ],
    });

    const remote = makeSnapshot({
      groups: [
        { id: 'bike_touring', name: 'Main Purchase Group', isTemplate: false, isPinned: false },
        { id: 'g_valid', name: 'Valid Group', isTemplate: false, isPinned: false },
      ],
      subGroups: [
        { id: 'sg_valid', groupId: 'g_valid', name: 'Valid SG', isPinned: false },
      ],
      items: base.items,
    });

    const merged = threeWayMerge(base, local, remote);

    // 1. Subgroup whose parent group was deleted is removed
    assert.equal(merged.subGroups.some((sg) => sg.id === 'sg_orphan_parent'), false);
    assert.deepEqual(merged.subGroups.map((sg) => sg.id), ['sg_valid']);

    // 2. Item whose parent group was deleted moves to default group ('bike_touring') with null subGroupId
    const orphanGroupItem = merged.items.find((i) => i.id === 'i_orphan_group');
    assert.ok(orphanGroupItem);
    assert.equal(orphanGroupItem.groupId, 'bike_touring');
    assert.equal(orphanGroupItem.subGroupId, null);

    // 3. Item whose parent subgroup was deleted moves to default subgroup (null)
    const orphanSgItem = merged.items.find((i) => i.id === 'i_orphan_sg');
    assert.ok(orphanSgItem);
    assert.equal(orphanSgItem.groupId, 'g_valid');
    assert.equal(orphanSgItem.subGroupId, null);

    // 4 & 5. Valid entities remain unchanged
    const validItem = merged.items.find((i) => i.id === 'i_valid');
    assert.ok(validItem);
    assert.equal(validItem.groupId, 'g_valid');
    assert.equal(validItem.subGroupId, 'sg_valid');
    assert.equal(validItem.name, 'Valid Item');
  });

  it('drops orphaned items whose deleted parent group was a template group', () => {
    const base = makeSnapshot({
      groups: [
        { id: 'bike_touring', name: 'Main Purchase Group', isTemplate: false, isPinned: false },
        { id: 'tpl_del', name: 'Deleted Template', isTemplate: true, isPinned: false },
        { id: 'g_del', name: 'Deleted Regular', isTemplate: false, isPinned: false },
      ],
      items: [
        { id: 'i_tpl', groupId: 'tpl_del', name: 'Template Item', quantity: 1, plannedPrice: 100, category: 'Other' },
      ],
    });

    const local = makeSnapshot({
      groups: base.groups,
      items: [
        { id: 'i_tpl', groupId: 'tpl_del', name: 'Template Item Edited', quantity: 2, plannedPrice: 100, category: 'Other' },
        { id: 'i_reg_orphan', groupId: 'g_del', name: 'Regular Orphan', quantity: 1, plannedPrice: 50, category: 'Other' },
      ],
    });

    const remote = makeSnapshot({
      groups: [
        { id: 'bike_touring', name: 'Main Purchase Group', isTemplate: false, isPinned: false },
      ],
      items: [],
    });

    const merged = threeWayMerge(base, local, remote);

    // Orphaned template item must be dropped, not moved to bike_touring
    assert.equal(merged.items.some((i) => i.id === 'i_tpl'), false);

    // Orphaned regular item still falls back to bike_touring
    const regularOrphan = merged.items.find((i) => i.id === 'i_reg_orphan');
    assert.ok(regularOrphan);
    assert.equal(regularOrphan.groupId, 'bike_touring');
  });
});
