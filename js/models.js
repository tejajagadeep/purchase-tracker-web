import { toLocalIsoString } from './formatters.js';

/**
 * Exact 1:1 schema replicas of PurchaseItem, PurchaseGroup, and SubGroup
 * from purchase_tracker/lib/models/*.dart
 */

function preserveOrLocalIso(raw) {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : toLocalIsoString(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : trimmed;
  }
  return null;
}

export function parsePurchaseItem(map) {
  const qty = Math.max(1, parseInt(map.quantity ?? 1, 10) || 1);

  let dates = [];
  if (Array.isArray(map.purchaseDates)) {
    dates = map.purchaseDates
      .map((e) => preserveOrLocalIso(e))
      .filter(Boolean);
  } else if (map.isPurchased === true || map.datePurchased != null) {
    const fallback = map.datePurchased != null ? preserveOrLocalIso(map.datePurchased) : toLocalIsoString();
    if (fallback) {
      dates = Array.from({ length: qty }, () => fallback);
    }
  }

  let unitPrices = [];
  if (Array.isArray(map.unitActualPrices)) {
    unitPrices = map.unitActualPrices.map((e) =>
      e === null || e === undefined ? null : Number(e)
    );
  }

  const isCompleted =
    map.isCompleted !== undefined && map.isCompleted !== null
      ? Boolean(map.isCompleted)
      : map.isPurchased === true;

  const datePurchased = dates.length > 0 ? dates[dates.length - 1] : null;

  return {
    id: String(map.id ?? ''),
    groupId: String(map.groupId ?? 'bike_touring'),
    subGroupId: map.subGroupId ?? null,
    name: String(map.name ?? ''),
    quantity: qty,
    plannedPrice: Number(map.plannedPrice) || 0,
    actualPrice:
      map.actualPrice !== null && map.actualPrice !== undefined
        ? Number(map.actualPrice)
        : null,
    unitActualPrices: unitPrices,
    category: String(map.category ?? 'Other'),
    purchaseDates: dates,
    isPurchased: isCompleted,
    isCompleted: isCompleted,
    notes: map.notes ?? null,
    datePurchased: datePurchased,
  };
}

export function serializePurchaseItem(item) {
  const normalized = parsePurchaseItem(item);
  return {
    id: normalized.id,
    groupId: normalized.groupId,
    subGroupId: normalized.subGroupId,
    name: normalized.name,
    quantity: normalized.quantity,
    plannedPrice: normalized.plannedPrice,
    actualPrice: normalized.actualPrice,
    unitActualPrices: normalized.unitActualPrices,
    category: normalized.category,
    purchaseDates: normalized.purchaseDates,
    isPurchased: normalized.isCompleted,
    isCompleted: normalized.isCompleted,
    notes: normalized.notes,
    datePurchased: normalized.datePurchased,
  };
}

export function getItemPurchasedQuantity(item) {
  return Array.isArray(item.purchaseDates) ? item.purchaseDates.length : 0;
}

export function isItemPurchased(item) {
  return Boolean(item.isCompleted);
}

export function getItemPlannedTotal(item) {
  return (Number(item.quantity) || 1) * (Number(item.plannedPrice) || 0);
}

export function getItemActualTotal(item) {
  const purchasedQty = getItemPurchasedQuantity(item);
  const unitPrices = Array.isArray(item.unitActualPrices) ? item.unitActualPrices : [];
  const plannedPrice = Number(item.plannedPrice) || 0;

  if (unitPrices.length > 0 && unitPrices.some((p) => p !== null && p !== undefined)) {
    let sum = 0;
    for (let i = 0; i < purchasedQty; i++) {
      if (i < unitPrices.length && unitPrices[i] !== null && unitPrices[i] !== undefined) {
        sum += Number(unitPrices[i]);
      } else {
        sum += plannedPrice;
      }
    }
    return sum;
  }
  const unitPrice =
    item.actualPrice !== null && item.actualPrice !== undefined
      ? Number(item.actualPrice)
      : plannedPrice;
  return purchasedQty * unitPrice;
}

export function getItemEffectiveTotal(item) {
  return getItemPurchasedQuantity(item) > 0
    ? getItemActualTotal(item)
    : getItemPlannedTotal(item);
}

export function getUnitPriceAt(item, index) {
  const unitPrices = Array.isArray(item.unitActualPrices) ? item.unitActualPrices : [];
  if (index < unitPrices.length && unitPrices[index] !== null && unitPrices[index] !== undefined) {
    return Number(unitPrices[index]);
  }
  if (item.actualPrice !== null && item.actualPrice !== undefined) {
    return Number(item.actualPrice);
  }
  return Number(item.plannedPrice) || 0;
}

export function parsePurchaseGroup(map) {
  return {
    id: String(map.id ?? ''),
    name: String(map.name ?? ''),
    description: map.description ?? null,
    iconName: String(map.iconName ?? 'two_wheeler'),
    targetBudget:
      map.targetBudget !== null && map.targetBudget !== undefined
        ? Number(map.targetBudget)
        : null,
    isTemplate: Boolean(map.isTemplate ?? false),
    isPinned: Boolean(map.isPinned ?? false),
    createdAt: preserveOrLocalIso(map.createdAt) || toLocalIsoString(),
  };
}

export function parseSubGroup(map) {
  return {
    id: String(map.id ?? ''),
    groupId: String(map.groupId ?? ''),
    name: String(map.name ?? ''),
    targetBudget:
      map.targetBudget !== null && map.targetBudget !== undefined
        ? Number(map.targetBudget)
        : null,
    isPinned: Boolean(map.isPinned ?? false),
    createdAt: preserveOrLocalIso(map.createdAt) || toLocalIsoString(),
  };
}

export function sortPinnedAndCreated(list) {
  return [...list].sort((a, b) => {
    if (Boolean(a.isPinned) === Boolean(b.isPinned)) {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }
    return a.isPinned ? -1 : 1;
  });
}

const DART_DOUBLE_KEYS = new Set([
  'targetBudget',
  'plannedPrice',
  'actualPrice',
  'unitActualPrices',
]);

function formatDartDoubleLiteral(num) {
  if (!Number.isFinite(num)) return 'null';
  if (Object.is(num, -0) || num === 0) return '0.0';
  return Number.isInteger(num) ? `${num}.0` : String(num);
}

/**
 * Serializes JSON identically to Dart's JsonEncoder.withIndent('  ') for schema double fields,
 * preserving `.0` on whole-number floats (`targetBudget`, `plannedPrice`, `actualPrice`,
 * `unitActualPrices`) so commits to purchases.json do not flip decimals with the Android app.
 */
export function stringifyDartCompatibleJson(value, parentKey = '', depth = 0) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    return DART_DOUBLE_KEYS.has(parentKey) ? formatDartDoubleLiteral(value) : String(value);
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const pad = '  '.repeat(depth + 1);
    const closePad = '  '.repeat(depth);
    const parts = value.map((item) => {
      const normalized = item === undefined ? null : item;
      return `${pad}${stringifyDartCompatibleJson(normalized, parentKey, depth + 1)}`;
    });
    return `[\n${parts.join(',\n')}\n${closePad}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    const pad = '  '.repeat(depth + 1);
    const closePad = '  '.repeat(depth);
    const parts = entries.map(
      ([k, v]) => `${pad}${JSON.stringify(k)}: ${stringifyDartCompatibleJson(v, k, depth + 1)}`
    );
    return `{\n${parts.join(',\n')}\n${closePad}}`;
  }
  return 'null';
}
