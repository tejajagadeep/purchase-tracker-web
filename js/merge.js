import { APP_CONSTANTS, sortCategoriesList } from './constants.js';
import { toLocalIsoString } from './formatters.js';

export const KNOWN_ROOT_KEYS = new Set([
  'app',
  'version',
  'exportedAt',
  'groups',
  'subGroups',
  'categories',
  'customCategoryIcons',
  'categoryRenames',
  'removedDefaultCategories',
  'currencySymbol',
  'items',
]);

function cloneJson(val) {
  return val == null ? null : JSON.parse(JSON.stringify(val));
}

export function deepEqualJson(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqualJson(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === 'object') {
    if (Array.isArray(b)) return false;
    const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
    const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqualJson(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

export function areSnapshotsEqualIgnoringExportedAt(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const copyA = { ...a };
  const copyB = { ...b };
  delete copyA.exportedAt;
  delete copyB.exportedAt;
  return deepEqualJson(copyA, copyB);
}

const KNOWN_GROUP_KEYS = new Set([
  'id',
  'name',
  'description',
  'iconName',
  'targetBudget',
  'isTemplate',
  'isPinned',
  'createdAt',
]);

const KNOWN_SUBGROUP_KEYS = new Set([
  'id',
  'groupId',
  'name',
  'targetBudget',
  'isPinned',
  'createdAt',
]);

const KNOWN_ITEM_KEYS = new Set([
  'id',
  'groupId',
  'subGroupId',
  'name',
  'quantity',
  'plannedPrice',
  'actualPrice',
  'unitActualPrices',
  'category',
  'purchaseDates',
  'isPurchased',
  'isCompleted',
  'notes',
  'datePurchased',
]);

function canonicalizeGroup(g) {
  const out = {
    id: String(g.id ?? ''),
    name: String(g.name ?? ''),
    description: g.description ?? null,
    iconName: String(g.iconName ?? 'two_wheeler'),
    targetBudget: g.targetBudget != null ? Number(g.targetBudget) : null,
    isTemplate: Boolean(g.isTemplate ?? false),
    isPinned: Boolean(g.isPinned ?? false),
    createdAt: g.createdAt ?? null,
  };
  for (const [k, v] of Object.entries(g)) {
    if (!KNOWN_GROUP_KEYS.has(k) && v !== undefined) out[k] = v;
  }
  return out;
}

function canonicalizeSubGroup(sg) {
  const out = {
    id: String(sg.id ?? ''),
    groupId: String(sg.groupId ?? ''),
    name: String(sg.name ?? ''),
    targetBudget: sg.targetBudget != null ? Number(sg.targetBudget) : null,
    isPinned: Boolean(sg.isPinned ?? false),
    createdAt: sg.createdAt ?? null,
  };
  for (const [k, v] of Object.entries(sg)) {
    if (!KNOWN_SUBGROUP_KEYS.has(k) && v !== undefined) out[k] = v;
  }
  return out;
}

function canonicalizeItem(item, categoryMapper = null) {
  const dates = Array.isArray(item.purchaseDates) ? item.purchaseDates : [];
  const unitPrices = Array.isArray(item.unitActualPrices)
    ? item.unitActualPrices.map((p) => (p == null ? null : Number(p)))
    : [];
  const isCompleted =
    item.isCompleted !== undefined && item.isCompleted !== null
      ? Boolean(item.isCompleted)
      : item.isPurchased === true;
  const rawCat = String(item.category ?? 'Other');
  const mappedCat = typeof categoryMapper === 'function' ? categoryMapper(rawCat) : rawCat;
  const out = {
    id: String(item.id ?? ''),
    groupId: String(item.groupId ?? 'bike_touring'),
    subGroupId: item.subGroupId ?? null,
    name: String(item.name ?? ''),
    quantity: Math.max(1, parseInt(item.quantity ?? 1, 10) || 1),
    plannedPrice: Number(item.plannedPrice) || 0,
    actualPrice: item.actualPrice != null ? Number(item.actualPrice) : null,
    unitActualPrices: unitPrices,
    category: mappedCat,
    purchaseDates: dates,
    isCompleted,
    notes: item.notes ?? null,
    datePurchased: item.datePurchased ?? (dates.length > 0 ? dates[dates.length - 1] : null),
  };
  for (const [k, v] of Object.entries(item)) {
    if (!KNOWN_ITEM_KEYS.has(k) && v !== undefined) out[k] = v;
  }
  return out;
}

function toIdMap(list) {
  const map = new Map();
  if (!Array.isArray(list)) return map;
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const id = String(entry.id ?? '');
    if (!id) continue;
    map.set(id, entry);
  }
  return map;
}

function mergeEntityList(baseList, localList, remoteList, canonicalize) {
  const baseById = toIdMap(baseList);
  const localById = toIdMap(localList);
  const remoteById = toIdMap(remoteList);

  const resolve = (id) => {
    const b = baseById.get(id);
    const l = localById.get(id);
    const r = remoteById.get(id);

    if (b !== undefined) {
      const bCanon = canonicalize(b, 'base');
      if (l !== undefined && r !== undefined) {
        const localChanged = !deepEqualJson(bCanon, canonicalize(l, 'local'));
        const remoteChanged = !deepEqualJson(bCanon, canonicalize(r, 'remote'));
        if (!localChanged && remoteChanged) {
          return { entity: cloneJson(r), source: 'remote' };
        }
        return { entity: cloneJson(l), source: localChanged ? 'local' : 'unchanged' };
      }
      if (l !== undefined && r === undefined) {
        const localChanged = !deepEqualJson(bCanon, canonicalize(l, 'local'));
        return localChanged ? { entity: cloneJson(l), source: 'local' } : null;
      }
      if (l === undefined && r !== undefined) {
        const remoteChanged = !deepEqualJson(bCanon, canonicalize(r, 'remote'));
        return remoteChanged ? { entity: cloneJson(r), source: 'remote' } : null;
      }
      return null;
    }

    if (l !== undefined) return { entity: cloneJson(l), source: 'local' };
    if (r !== undefined) return { entity: cloneJson(r), source: 'remote' };
    return null;
  };

  const merged = [];
  const sources = [];
  const seen = new Set();

  for (const list of [localList || [], remoteList || []]) {
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const id = String(entry.id ?? '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const resolved = resolve(id);
      if (resolved) {
        merged.push(resolved.entity);
        sources.push(resolved);
      }
    }
  }

  return { merged, sources };
}

function mergeCategories(base, local, remote, mergedItemSources) {
  const toCatList = (obj) =>
    Array.isArray(obj?.categories) ? obj.categories.map((c) => String(c)).filter(Boolean) : [];

  const baseCats = base ? toCatList(base) : [];
  const localCats = toCatList(local);
  const remoteCats = toCatList(remote);

  const baseSet = new Set(baseCats);
  const localSet = new Set(localCats);
  const remoteSet = new Set(remoteCats);

  const deletedByLocal = new Set(baseCats.filter((c) => !localSet.has(c)));
  const deletedByRemote = new Set(baseCats.filter((c) => !remoteSet.has(c)));

  const localUsedCats = new Set();
  const remoteUsedCats = new Set();
  for (const entry of mergedItemSources) {
    const cat = entry.entity?.category ? String(entry.entity.category) : null;
    if (!cat) continue;
    if (entry.source === 'local') localUsedCats.add(cat);
    if (entry.source === 'remote') remoteUsedCats.add(cat);
  }

  const combined = [];
  const seenLower = new Set();
  const addCat = (c) => {
    const lower = c.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      combined.push(c);
    }
  };

  for (const c of localCats) {
    if (deletedByRemote.has(c) && !localUsedCats.has(c)) continue;
    addCat(c);
  }

  for (const c of remoteCats) {
    if (deletedByLocal.has(c) && !remoteUsedCats.has(c)) continue;
    addCat(c);
  }

  // Ensure categories referenced by surviving merged items are never orphaned
  for (const entry of mergedItemSources) {
    const cat = entry.entity?.category ? String(entry.entity.category) : null;
    if (cat && (localSet.has(cat) || remoteSet.has(cat))) {
      addCat(cat);
    }
  }

  return sortCategoriesList(combined);
}

function normalizeCurrency(obj) {
  return typeof obj?.currencySymbol === 'string' && obj.currencySymbol.trim()
    ? obj.currencySymbol.trim()
    : '₹';
}

function normalizeCustomIcons(obj) {
  if (
    obj?.customCategoryIcons &&
    typeof obj.customCategoryIcons === 'object' &&
    !Array.isArray(obj.customCategoryIcons)
  ) {
    return obj.customCategoryIcons;
  }
  return {};
}

function mergeCurrency(base, local, remote) {
  if (!base) {
    const localHas = typeof local?.currencySymbol === 'string' && local.currencySymbol.trim().length > 0;
    const remoteHas = typeof remote?.currencySymbol === 'string' && remote.currencySymbol.trim().length > 0;
    if (localHas) return normalizeCurrency(local);
    if (remoteHas) return normalizeCurrency(remote);
    return '₹';
  }
  const baseCur = normalizeCurrency(base);
  const localCur = normalizeCurrency(local);
  const remoteCur = normalizeCurrency(remote);
  if (localCur !== baseCur) return localCur;
  if (remoteCur !== baseCur) return remoteCur;
  return localCur;
}

function mergeCustomCategoryIcons(base, local, remote) {
  const localIcons = normalizeCustomIcons(local);
  const remoteIcons = normalizeCustomIcons(remote);
  if (!base) {
    if (Object.keys(localIcons).length > 0) return cloneJson(localIcons);
    return cloneJson(remoteIcons);
  }
  const baseIcons = normalizeCustomIcons(base);
  const localChanged = !deepEqualJson(baseIcons, localIcons);
  const remoteChanged = !deepEqualJson(baseIcons, remoteIcons);
  if (localChanged) return cloneJson(localIcons);
  if (remoteChanged) return cloneJson(remoteIcons);
  return cloneJson(localIcons);
}

function normalizeCategoryRenamesMap(obj) {
  const raw = obj?.categoryRenames;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k ?? '').trim();
    const val = typeof v === 'string' ? v.trim() : '';
    if (key && val && key !== val) {
      out[key] = val;
    }
  }
  return out;
}

function normalizeRemovedDefaultsList(obj) {
  const raw = obj?.removedDefaultCategories;
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    const str = String(entry ?? '').trim();
    if (str && !seen.has(str)) {
      seen.add(str);
      out.push(str);
    }
  }
  out.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  return out;
}

function mergeCategoryRenames(base, local, remote) {
  const localRenames = normalizeCategoryRenamesMap(local);
  const remoteRenames = normalizeCategoryRenamesMap(remote);

  if (!base) {
    return { ...remoteRenames, ...localRenames };
  }

  const baseRenames = normalizeCategoryRenamesMap(base);
  const allKeys = new Set([
    ...Object.keys(baseRenames),
    ...Object.keys(localRenames),
    ...Object.keys(remoteRenames),
  ]);

  const result = {};
  for (const k of allKeys) {
    const hasBase = Object.prototype.hasOwnProperty.call(baseRenames, k);
    const hasLocal = Object.prototype.hasOwnProperty.call(localRenames, k);
    const hasRemote = Object.prototype.hasOwnProperty.call(remoteRenames, k);

    const bVal = hasBase ? baseRenames[k] : undefined;
    const lVal = hasLocal ? localRenames[k] : undefined;
    const rVal = hasRemote ? remoteRenames[k] : undefined;

    const localChanged = hasBase !== hasLocal || (hasBase && lVal !== bVal);
    const remoteChanged = hasBase !== hasRemote || (hasBase && rVal !== bVal);

    if (localChanged) {
      if (hasLocal) result[k] = lVal;
    } else if (remoteChanged) {
      if (hasRemote) result[k] = rVal;
    } else if (hasLocal) {
      result[k] = lVal;
    }
  }

  return result;
}

function mergeRemovedDefaultCategories(base, local, remote) {
  const localRemoved = normalizeRemovedDefaultsList(local);
  const remoteRemoved = normalizeRemovedDefaultsList(remote);

  if (!base) {
    const unionSet = new Set([...localRemoved, ...remoteRemoved]);
    return Array.from(unionSet).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }

  const baseSet = new Set(normalizeRemovedDefaultsList(base));
  const localSet = new Set(localRemoved);
  const remoteSet = new Set(remoteRemoved);

  const deletedByLocal = new Set([...baseSet].filter((c) => !localSet.has(c)));
  const deletedByRemote = new Set([...baseSet].filter((c) => !remoteSet.has(c)));

  const union = new Set();
  for (const c of localRemoved) {
    if (!deletedByRemote.has(c)) union.add(c);
  }
  for (const c of remoteRemoved) {
    if (!deletedByLocal.has(c)) union.add(c);
  }
  return Array.from(union).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

function resolveCategoryRenames(cleanedRaw) {
  const resolved = {};
  for (const startKey of Object.keys(cleanedRaw)) {
    let cur = startKey;
    const visited = new Set([cur]);
    let hitCycle = false;
    while (Object.prototype.hasOwnProperty.call(cleanedRaw, cur)) {
      const next = cleanedRaw[cur];
      if (!next || next === cur || visited.has(next)) {
        hitCycle = true;
        break;
      }
      visited.add(next);
      cur = next;
    }
    if (!hitCycle && cur !== startKey) {
      resolved[startKey] = cur;
    }
  }
  return resolved;
}

/**
 * Pure normalization function resolving categoryRenames chains (with cycle guard)
 * and rewriting items, categories, and customCategoryIcons consistently.
 * @param {object} data Root JSON snapshot
 * @returns {object} Normalized snapshot
 */
export function normalizeCategories(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return data;
  }

  const hasRenamesProp = Object.prototype.hasOwnProperty.call(data, 'categoryRenames');
  const hasRemovedProp = Object.prototype.hasOwnProperty.call(data, 'removedDefaultCategories');
  if (!hasRenamesProp && !hasRemovedProp) {
    return data;
  }

  const cleanedRaw = normalizeCategoryRenamesMap(data);
  const resolvedRenames = resolveCategoryRenames(cleanedRaw);
  const resolvedKeys = Object.keys(resolvedRenames);
  const removedDefaults = normalizeRemovedDefaultsList(data);

  const out = { ...data };

  if (resolvedKeys.length > 0 && Array.isArray(data.items)) {
    out.items = data.items.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const cat = String(item.category ?? 'Other');
      const mapped = Object.prototype.hasOwnProperty.call(resolvedRenames, cat)
        ? resolvedRenames[cat]
        : cat;
      if (mapped !== cat) {
        return { ...item, category: mapped };
      }
      return item;
    });
  }

  if (resolvedKeys.length > 0 && Array.isArray(data.categories)) {
    const nextCats = [];
    const seenLower = new Set();
    const addCat = (c) => {
      const str = String(c ?? '').trim();
      if (!str) return;
      const lower = str.toLowerCase();
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        nextCats.push(str);
      }
    };
    for (const c of data.categories) {
      const raw = String(c ?? '').trim();
      if (!raw) continue;
      const mapped = Object.prototype.hasOwnProperty.call(resolvedRenames, raw)
        ? resolvedRenames[raw]
        : raw;
      addCat(mapped);
    }
    if (Array.isArray(out.items) && resolvedKeys.length > 0) {
      for (const item of out.items) {
        if (item && typeof item === 'object' && item.category) {
          addCat(item.category);
        }
      }
    }
    out.categories = sortCategoriesList(nextCats);
  }

  if (
    data.customCategoryIcons &&
    typeof data.customCategoryIcons === 'object' &&
    !Array.isArray(data.customCategoryIcons) &&
    resolvedKeys.length > 0
  ) {
    const nextIcons = { ...data.customCategoryIcons };
    for (const oldName of resolvedKeys) {
      if (Object.prototype.hasOwnProperty.call(nextIcons, oldName)) {
        const target = resolvedRenames[oldName];
        if (target && !Object.prototype.hasOwnProperty.call(nextIcons, target) && target !== 'Other') {
          nextIcons[target] = nextIcons[oldName];
        }
        delete nextIcons[oldName];
      }
    }
    if (Object.keys(nextIcons).length > 0) {
      out.customCategoryIcons = nextIcons;
    } else {
      delete out.customCategoryIcons;
    }
  }

  if (resolvedKeys.length > 0) {
    out.categoryRenames = resolvedRenames;
  } else {
    delete out.categoryRenames;
  }

  if (removedDefaults.length > 0) {
    out.removedDefaultCategories = removedDefaults;
  } else {
    delete out.removedDefaultCategories;
  }

  return out;
}

function mergeUnknownRootFields(base, local, remote) {
  const result = {};
  const keys = new Set();
  for (const obj of [base, local, remote]) {
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      for (const k of Object.keys(obj)) {
        if (!KNOWN_ROOT_KEYS.has(k) && obj[k] !== undefined) keys.add(k);
      }
    }
  }

  for (const k of keys) {
    const inLocal = Boolean(local && Object.prototype.hasOwnProperty.call(local, k) && local[k] !== undefined);
    const inRemote = Boolean(remote && Object.prototype.hasOwnProperty.call(remote, k) && remote[k] !== undefined);

    if (!base) {
      if (inLocal) result[k] = cloneJson(local[k]);
      else if (inRemote) result[k] = cloneJson(remote[k]);
      continue;
    }

    const inBase = Boolean(Object.prototype.hasOwnProperty.call(base, k) && base[k] !== undefined);
    const localChanged = inBase !== inLocal || (inBase && !deepEqualJson(base[k], local[k]));
    const remoteChanged = inBase !== inRemote || (inBase && !deepEqualJson(base[k], remote[k]));

    if (localChanged) {
      if (inLocal) result[k] = cloneJson(local[k]);
    } else if (remoteChanged) {
      if (inRemote) result[k] = cloneJson(remote[k]);
    } else if (inLocal) {
      result[k] = cloneJson(local[k]);
    }
  }

  return result;
}

function collectTemplateGroupIds(base, local, remote) {
  const ids = new Set();
  for (const snapshot of [base, local, remote]) {
    const rawGroups = Array.isArray(snapshot?.groups) ? snapshot.groups : [];
    for (const g of rawGroups) {
      if (g && typeof g === 'object' && g.id != null && Boolean(g.isTemplate)) {
        const id = String(g.id);
        if (id) ids.add(id);
      }
    }
  }
  return ids;
}

function enforceReferentialIntegrity(
  groups,
  subGroups,
  items,
  fallbackCreatedAt,
  templateGroupIds = new Set()
) {
  const DEFAULT_GROUP_ID = 'bike_touring';
  const validGroupIds = new Set(
    groups.map((g) => String(g?.id ?? '')).filter(Boolean)
  );

  const cleanedSubGroups = subGroups.filter((sg) =>
    validGroupIds.has(String(sg?.groupId ?? ''))
  );
  const validSubGroupsById = new Map(
    cleanedSubGroups.map((sg) => [String(sg.id), sg])
  );

  const cleanedItems = [];
  for (const item of items) {
    const gId = String(item?.groupId ?? '');
    if (!validGroupIds.has(gId)) {
      if (templateGroupIds.has(gId)) {
        continue;
      }
      if (!validGroupIds.has(DEFAULT_GROUP_ID)) {
        groups.push({
          id: DEFAULT_GROUP_ID,
          name: 'Main Purchase Group',
          description: 'Default purchase group',
          iconName: 'folder_outlined',
          targetBudget: null,
          isTemplate: false,
          isPinned: false,
          createdAt: fallbackCreatedAt,
        });
        validGroupIds.add(DEFAULT_GROUP_ID);
      }
      cleanedItems.push({
        ...item,
        groupId: DEFAULT_GROUP_ID,
        subGroupId: null,
      });
      continue;
    }

    if (item.subGroupId != null) {
      const sg = validSubGroupsById.get(String(item.subGroupId));
      if (!sg || String(sg.groupId ?? '') !== gId) {
        cleanedItems.push({
          ...item,
          subGroupId: null,
        });
        continue;
      }
    }

    cleanedItems.push(item);
  }

  return {
    groups,
    subGroups: cleanedSubGroups,
    items: cleanedItems,
  };
}

function collectSupersededRemoteTargets(base, local, remote, mergedRenames, resolvedMerged) {
  const localRenames = normalizeCategoryRenamesMap(local);
  const remoteRenames = normalizeCategoryRenamesMap(remote);
  const resolvedLocal = resolveCategoryRenames(localRenames);
  const resolvedRemote = resolveCategoryRenames(remoteRenames);

  const baseCatsLower = new Set(
    (Array.isArray(base?.categories) ? base.categories : []).map((c) =>
      String(c ?? '').trim().toLowerCase()
    )
  );
  const localCatsLower = new Set(
    (Array.isArray(local?.categories) ? local.categories : []).map((c) =>
      String(c ?? '').trim().toLowerCase()
    )
  );

  const aliases = {};
  for (const [k, lVal] of Object.entries(resolvedLocal)) {
    const rVal = resolvedRemote[k] ?? remoteRenames[k];
    const winTarget = resolvedMerged[k] ?? mergedRenames[k];
    if (!winTarget || !rVal || rVal === winTarget) continue;
    if (
      lVal === winTarget &&
      !baseCatsLower.has(rVal.toLowerCase()) &&
      !localCatsLower.has(rVal.toLowerCase()) &&
      !Object.prototype.hasOwnProperty.call(mergedRenames, rVal) &&
      !Object.prototype.hasOwnProperty.call(resolvedMerged, rVal)
    ) {
      aliases[rVal] = winTarget;
    }
  }
  return aliases;
}

/**
 * Pure three-way merge for Purchase Tracker JSON snapshots.
 * @param {object|null|undefined} base Last successfully synchronized snapshot (or null)
 * @param {object} local Current local snapshot
 * @param {object} remote Latest remote snapshot
 * @returns {object} Merged JSON snapshot
 */
export function threeWayMerge(base, local, remote) {
  const safeBase = base && typeof base === 'object' && !Array.isArray(base) ? base : null;
  const safeLocal = local && typeof local === 'object' && !Array.isArray(local) ? local : {};
  const safeRemote = remote && typeof remote === 'object' && !Array.isArray(remote) ? remote : {};

  const baseCategoryRenames = mergeCategoryRenames(safeBase, safeLocal, safeRemote);
  const resolvedBaseRenames = resolveCategoryRenames(baseCategoryRenames);
  const supersededAliases = collectSupersededRemoteTargets(
    safeBase,
    safeLocal,
    safeRemote,
    baseCategoryRenames,
    resolvedBaseRenames
  );
  const categoryRenames = { ...baseCategoryRenames, ...supersededAliases };
  const resolvedRemoteRenames = resolveCategoryRenames(categoryRenames);

  const mapLocalOrBaseCategory = (cat) =>
    Object.prototype.hasOwnProperty.call(resolvedBaseRenames, cat)
      ? resolvedBaseRenames[cat]
      : cat;
  const mapRemoteCategory = (cat) =>
    Object.prototype.hasOwnProperty.call(resolvedRemoteRenames, cat)
      ? resolvedRemoteRenames[cat]
      : cat;
  const canonicalizeMergedItem = (item, side = 'local') =>
    canonicalizeItem(item, side === 'remote' ? mapRemoteCategory : mapLocalOrBaseCategory);

  const { merged: rawGroups } = mergeEntityList(
    safeBase?.groups,
    safeLocal.groups,
    safeRemote.groups,
    canonicalizeGroup
  );
  const { merged: rawSubGroups } = mergeEntityList(
    safeBase?.subGroups,
    safeLocal.subGroups,
    safeRemote.subGroups,
    canonicalizeSubGroup
  );
  const { merged: rawItems, sources: itemSources } = mergeEntityList(
    safeBase?.items,
    safeLocal.items,
    safeRemote.items,
    canonicalizeMergedItem
  );

  const fallbackCreatedAt =
    safeLocal.exportedAt || safeRemote.exportedAt || toLocalIsoString();
  const templateGroupIds = collectTemplateGroupIds(safeBase, safeLocal, safeRemote);
  const { groups, subGroups, items } = enforceReferentialIntegrity(
    rawGroups,
    rawSubGroups,
    rawItems,
    fallbackCreatedAt,
    templateGroupIds
  );

  const categories = mergeCategories(safeBase, safeLocal, safeRemote, itemSources);
  const currencySymbol = mergeCurrency(safeBase, safeLocal, safeRemote);
  const customCategoryIcons = mergeCustomCategoryIcons(safeBase, safeLocal, safeRemote);
  const removedDefaultCategories = mergeRemovedDefaultCategories(safeBase, safeLocal, safeRemote);
  const unknownFields = mergeUnknownRootFields(safeBase, safeLocal, safeRemote);

  const out = {
    app: safeLocal.app || safeRemote.app || safeBase?.app || APP_CONSTANTS.appName,
    version: safeLocal.version || safeRemote.version || safeBase?.version || APP_CONSTANTS.appVersion,
    exportedAt: safeLocal.exportedAt || safeRemote.exportedAt || toLocalIsoString(),
    groups,
    subGroups,
    categories,
    ...(Object.keys(customCategoryIcons).length > 0 ? { customCategoryIcons } : {}),
    ...(Object.keys(categoryRenames).length > 0 ? { categoryRenames } : {}),
    ...(removedDefaultCategories.length > 0 ? { removedDefaultCategories } : {}),
    currencySymbol,
    items,
  };

  for (const [k, v] of Object.entries(unknownFields)) {
    out[k] = v;
  }

  return normalizeCategories(out);
}
