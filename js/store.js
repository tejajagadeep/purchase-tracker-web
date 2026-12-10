import {
  APP_CONSTANTS,
  CATEGORY_ALL,
  DEFAULT_CATEGORIES,
  sortCategoriesList,
} from './constants.js';
import { setCurrencySymbol, getCurrencySymbol, toLocalIsoString } from './formatters.js';
import {
  parsePurchaseGroup,
  parsePurchaseItem,
  parseSubGroup,
  serializePurchaseItem,
  getItemPlannedTotal,
  getItemActualTotal,
  getItemEffectiveTotal,
  getItemPurchasedQuantity,
  getUnitPriceAt,
  isItemPurchased,
  sortPinnedAndCreated,
  stringifyDartCompatibleJson,
} from './models.js';
import {
  fetchPurchasesFile,
  savePurchasesFile,
  validateAndInitLogin,
} from './githubStorage.js';
import {
  KNOWN_ROOT_KEYS,
  areSnapshotsEqualIgnoringExportedAt,
  deepEqualJson,
  normalizeCategories,
  threeWayMerge,
} from './merge.js';

const AUTH_STORAGE_KEY = 'pt_github_auth_v1';
const DATA_CACHE_KEY = 'pt_cached_data_v1';
const CURRENCY_KEY = 'app_currency_symbol_v1';
const CUSTOM_ICONS_KEY = 'custom_category_icons_v1';
const CATEGORY_RENAMES_KEY = 'pt_category_renames_v1';
const REMOVED_DEFAULTS_KEY = 'pt_removed_default_categories_v1';
const ACTIVE_GROUP_KEY = 'pt_active_group_id_v1';
const THEME_KEY = 'pt_theme_mode_v1';
const LAST_SYNC_KEY = 'pt_last_synced_at_v1';
const LAST_SYNC_SHA_KEY = 'pt_last_synced_sha_v1';
const LAST_SYNC_SNAPSHOT_KEY = 'pt_last_synced_snapshot_v1';
const PENDING_WRITE_KEY = 'pt_pending_write_v1';

function cloneJson(val) {
  return val == null ? null : JSON.parse(JSON.stringify(val));
}

export { areSnapshotsEqualIgnoringExportedAt, deepEqualJson };

export function createDefaultGroup() {
  return parsePurchaseGroup({
    id: 'bike_touring',
    name: 'Main Purchase Group',
    description: 'Default purchase group',
    iconName: 'folder_outlined',
    targetBudget: null,
    isTemplate: false,
    isPinned: false,
    createdAt: toLocalIsoString(),
  });
}

export function createDefaultTemplateGroup() {
  return parsePurchaseGroup({
    id: 'template_general',
    name: 'General Master Template',
    description: 'Default master template',
    iconName: 'copy_outlined',
    isTemplate: true,
    isPinned: false,
    createdAt: toLocalIsoString(),
  });
}

export function createEmptyRootSchema() {
  return {
    app: APP_CONSTANTS.appName,
    version: APP_CONSTANTS.appVersion,
    exportedAt: toLocalIsoString(),
    groups: [createDefaultGroup()],
    subGroups: [],
    categories: sortCategoriesList(DEFAULT_CATEGORIES),
    currencySymbol: getCurrencySymbol() || '₹',
    items: [],
  };
}

class AppStore {
  constructor() {
    this.auth = null; // { owner, repo, token }
    this.groups = []; // includes templates (isTemplate: true)
    this.subGroups = [];
    this.items = [];
    this.categories = sortCategoriesList(DEFAULT_CATEGORIES);
    this.customIcons = {};
    this.categoryRenames = this._loadCategoryRenames();
    this.removedDefaultCategories = this._loadRemovedDefaults();
    this.unknownRootFields = {};

    this.activeGroupId = null;
    this.activeSubGroupId = null;

    // UI Filters
    this.searchQuery = '';
    this.selectedCategory = CATEGORY_ALL;
    this.statusFilter = 'all'; // 'all' | 'pending' | 'purchased'
    this.sortOption = 'name'; // 'name' | 'price' | 'date' | 'status'
    this.isSortAscending = true;
    this.isSearching = false;

    // Sync state
    this._hasPendingWrite = this._loadPendingWriteFlag();
    this.syncStatus = !navigator.onLine
      ? 'offline'
      : this._hasPendingWrite
      ? 'saving'
      : 'synced'; // 'synced' | 'saving' | 'syncing' | 'error' | 'offline'
    this.syncError = null;
    this.lastSyncedAt = localStorage.getItem(LAST_SYNC_KEY) || null;
    this.lastSyncedSha = localStorage.getItem(LAST_SYNC_SHA_KEY) || null;
    this.lastSyncedSnapshot = this._loadLastSyncedSnapshot();
    this._isSaving = false;
    this._saveTimer = null;
    this._sessionEpoch = 0;
    this._mutationEpoch = 0;
    this._listeners = new Set();

    // Theme
    this.themeMode = localStorage.getItem(THEME_KEY) || 'system'; // 'system' | 'light' | 'dark'

    // Currency
    const savedCurrency = localStorage.getItem(CURRENCY_KEY);
    if (savedCurrency) {
      setCurrencySymbol(savedCurrency);
    }

    window.addEventListener('online', () => {
      if (this.auth) {
        if (this.hasPendingWrite) {
          this.pullFromGitHub({ silent: false });
        } else {
          this.syncStatus = 'synced';
          this.notify();
        }
      }
    });

    window.addEventListener('offline', () => {
      if (this.auth) {
        this.syncStatus = 'offline';
        this.notify();
      }
    });
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  notify() {
    this._listeners.forEach((fn) => {
      try {
        fn(this);
      } catch (err) {
        console.error('Store listener error:', err);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // AUTHENTICATION & SESSION
  // ---------------------------------------------------------------------------

  _loadPendingWriteFlag() {
    try {
      return localStorage.getItem(PENDING_WRITE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  get hasPendingWrite() {
    return this._hasPendingWrite;
  }

  set hasPendingWrite(val) {
    const next = Boolean(val);
    this._hasPendingWrite = next;
    try {
      if (next) {
        localStorage.setItem(PENDING_WRITE_KEY, 'true');
      } else {
        localStorage.removeItem(PENDING_WRITE_KEY);
      }
    } catch (err) {
      console.warn('Pending write flag persistence failed:', err);
    }
  }

  _loadLastSyncedSnapshot() {
    try {
      const raw = localStorage.getItem(LAST_SYNC_SNAPSHOT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  _saveLastSyncedState(sha, snapshot) {
    this.lastSyncedSha = sha || null;
    try {
      if (this.lastSyncedSha) {
        localStorage.setItem(LAST_SYNC_SHA_KEY, this.lastSyncedSha);
      } else {
        localStorage.removeItem(LAST_SYNC_SHA_KEY);
      }
    } catch (err) {
      console.warn('SHA save failed:', err);
    }
    this._saveLastSyncedSnapshot(snapshot);
  }

  _saveLastSyncedSnapshot(snapshot) {
    this.lastSyncedSnapshot = snapshot ? cloneJson(snapshot) : null;
    try {
      if (this.lastSyncedSnapshot) {
        localStorage.setItem(LAST_SYNC_SNAPSHOT_KEY, JSON.stringify(this.lastSyncedSnapshot));
      } else {
        localStorage.removeItem(LAST_SYNC_SNAPSHOT_KEY);
      }
    } catch (err) {
      console.warn('Snapshot save failed:', err);
    }
  }

  loadSavedAuth() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.owner && parsed.repo && parsed.token) {
        this.auth = parsed;
        return parsed;
      }
    } catch {
      return null;
    }
    return null;
  }

  saveAuth(auth) {
    this.auth = {
      owner: auth.owner.trim(),
      repo: auth.repo.trim(),
      token: auth.token.trim(),
    };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(this.auth));
  }

  async login(credentials) {
    const clean = {
      owner: credentials.owner.trim(),
      repo: credentials.repo.trim(),
      token: credentials.token.trim(),
    };

    const epoch = ++this._sessionEpoch;
    const result = await validateAndInitLogin(clean, createEmptyRootSchema);
    if (epoch !== this._sessionEpoch) return result;
    this.saveAuth(clean);
    this.applyRawData(result.parsed, { saveCache: true, replaceIcons: true });
    this._saveLastSyncedState(result.sha, result.parsed);
    this.syncStatus = navigator.onLine ? 'synced' : 'offline';
    this.syncError = null;
    this.lastSyncedAt = new Date().toISOString();
    localStorage.setItem(LAST_SYNC_KEY, this.lastSyncedAt);
    this.notify();
    return result;
  }

  logout({ confirmed = false, confirmFn = null } = {}) {
    if (this.hasPendingWrite && !confirmed) {
      if (typeof confirmFn === 'function') {
        const ok = confirmFn();
        if (ok && typeof ok.then === 'function') {
          return ok.then((approved) => {
            if (!approved) return false;
            return this.logout({ confirmed: true });
          });
        }
        if (!ok) return false;
      } else if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        const ok = window.confirm(
          'You have unsynchronized changes that have not been pushed to GitHub. Logging out will discard them. Continue?'
        );
        if (!ok) return false;
      } else {
        return false;
      }
    }

    this._sessionEpoch++;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this.auth = null;
    this.groups = [];
    this.subGroups = [];
    this.items = [];
    this.categories = sortCategoriesList(DEFAULT_CATEGORIES);
    this.customIcons = {};
    this.categoryRenames = {};
    this.removedDefaultCategories = [];
    this.unknownRootFields = {};
    this.activeGroupId = null;
    this.activeSubGroupId = null;
    this.searchQuery = '';
    this.selectedCategory = CATEGORY_ALL;
    this.statusFilter = 'all';
    this.sortOption = 'name';
    this.isSortAscending = true;
    this.isSearching = false;
    this.hasPendingWrite = false;
    this._isSaving = false;
    this.syncStatus = 'synced';
    this.syncError = null;
    this.lastSyncedAt = null;
    this.lastSyncedSha = null;
    this.lastSyncedSnapshot = null;
    localStorage.clear();
    setCurrencySymbol('₹');
    this.themeMode = 'system';
    this.notify();
    return true;
  }

  // ---------------------------------------------------------------------------
  // DATA LOADING, CACHING & GITHUB SYNC
  // ---------------------------------------------------------------------------

  loadFromCache() {
    try {
      const savedIcons = localStorage.getItem(CUSTOM_ICONS_KEY);
      if (savedIcons) {
        this.customIcons = JSON.parse(savedIcons) || {};
      }
    } catch {
      this.customIcons = {};
    }

    try {
      const cachedRaw = localStorage.getItem(DATA_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        this.applyRawData(parsed, { saveCache: false });
        return true;
      }
    } catch {
      // ignore corrupted cache
    }
    return false;
  }

  _loadCategoryRenames() {
    try {
      const raw = localStorage.getItem(CATEGORY_RENAMES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const out = {};
          for (const [k, v] of Object.entries(parsed)) {
            const key = String(k ?? '').trim();
            const val = typeof v === 'string' ? v.trim() : '';
            if (key && val && key !== val) out[key] = val;
          }
          return out;
        }
      }
    } catch {
      // ignore corrupted renames
    }
    return {};
  }

  _loadRemovedDefaults() {
    try {
      const raw = localStorage.getItem(REMOVED_DEFAULTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return Array.from(
            new Set(parsed.map((c) => String(c ?? '').trim()).filter(Boolean))
          ).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
        }
      }
    } catch {
      // ignore corrupted list
    }
    return [];
  }

  _persistCategoryTracking() {
    try {
      if (Object.keys(this.categoryRenames).length > 0) {
        localStorage.setItem(CATEGORY_RENAMES_KEY, JSON.stringify(this.categoryRenames));
      } else {
        localStorage.removeItem(CATEGORY_RENAMES_KEY);
      }
      if (this.removedDefaultCategories.length > 0) {
        localStorage.setItem(
          REMOVED_DEFAULTS_KEY,
          JSON.stringify(this.removedDefaultCategories)
        );
      } else {
        localStorage.removeItem(REMOVED_DEFAULTS_KEY);
      }
      localStorage.setItem(CUSTOM_ICONS_KEY, JSON.stringify(this.customIcons));
    } catch (err) {
      console.warn('Category tracking persistence failed:', err);
    }
  }

  saveToCache() {
    try {
      const payload = this.buildExportObject();
      localStorage.setItem(DATA_CACHE_KEY, JSON.stringify(payload));
      this._persistCategoryTracking();
      localStorage.setItem(CURRENCY_KEY, getCurrencySymbol());
      if (this.activeGroupId) {
        localStorage.setItem(ACTIVE_GROUP_KEY, this.activeGroupId);
      }
    } catch (err) {
      console.warn('Cache write failed:', err);
    }
  }

  async pullFromGitHub({ silent = false } = {}) {
    if (!this.auth) return false;
    if (!navigator.onLine) {
      this.syncStatus = 'offline';
      this.notify();
      return false;
    }

    const epoch = this._sessionEpoch;
    const authSnapshot = this.auth;

    if (!silent) {
      this.syncStatus = 'syncing';
      this.syncError = null;
      this.notify();
    }

    try {
      const res = await fetchPurchasesFile(authSnapshot);
      if (epoch !== this._sessionEpoch || !this.auth) return false;

      if (this.hasPendingWrite) {
        if (!res.exists) {
          return await this.flushToGitHub();
        }
        const localSnapshot = this.buildExportObject();
        const merged = threeWayMerge(this.lastSyncedSnapshot, localSnapshot, res.parsed);
        this.applyRawData(merged, { saveCache: true, replaceIcons: true });
        // Update expected SHA to latest remote SHA while keeping base snapshot until push confirms,
        // or if merged equals remote already, record remote as synced and clear pending flag.
        if (areSnapshotsEqualIgnoringExportedAt(merged, res.parsed)) {
          this._saveLastSyncedState(res.sha, res.parsed);
          this.hasPendingWrite = false;
          this.syncStatus = 'synced';
          this.syncError = null;
          this.lastSyncedAt = new Date().toISOString();
          localStorage.setItem(LAST_SYNC_KEY, this.lastSyncedAt);
          this.notify();
          return true;
        }
        this._saveLastSyncedState(res.sha, this.lastSyncedSnapshot);
        return await this.flushToGitHub();
      }

      if (!res.exists) {
        const initial = createEmptyRootSchema();
        const saved = await savePurchasesFile(authSnapshot, initial, 'Initialize purchases.json');
        if (epoch !== this._sessionEpoch || !this.auth) return false;
        this.applyRawData(initial, { saveCache: true });
        this._saveLastSyncedState(saved.sha, initial);
      } else {
        this.applyRawData(res.parsed, { saveCache: true, replaceIcons: true });
        this._saveLastSyncedState(res.sha, res.parsed);
      }
      this.syncStatus = 'synced';
      this.syncError = null;
      this.lastSyncedAt = new Date().toISOString();
      localStorage.setItem(LAST_SYNC_KEY, this.lastSyncedAt);
      this.notify();
      return true;
    } catch (err) {
      if (epoch !== this._sessionEpoch || !this.auth) return false;
      this.syncStatus = navigator.onLine ? 'error' : 'offline';
      this.syncError = err.message || 'Failed to sync with GitHub.';
      this.notify();
      return false;
    }
  }

  scheduleSave({ immediate = false } = {}) {
    this._mutationEpoch++;
    this.saveToCache();
    if (!this.auth) return;

    this.hasPendingWrite = true;
    if (!navigator.onLine) {
      this.syncStatus = 'offline';
      this.notify();
      return;
    }

    this.syncStatus = 'saving';
    this.syncError = null;
    this.notify();

    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }

    if (immediate) {
      this.flushToGitHub();
    } else {
      this._saveTimer = setTimeout(() => {
        this._saveTimer = null;
        this.flushToGitHub();
      }, 450);
    }
  }

  async flushToGitHub() {
    if (!this.auth) return true;
    if (!navigator.onLine) {
      this.syncStatus = 'offline';
      this.notify();
      return false;
    }
    if (this._isSaving) {
      // Another flush is running; hasPendingWrite remains true so it will re-run
      return true;
    }

    const epoch = this._sessionEpoch;
    const authSnapshot = this.auth;
    this._isSaving = true;
    this.syncStatus = 'saving';
    this.syncError = null;
    this.notify();

    try {
      while (this.hasPendingWrite) {
        if (epoch !== this._sessionEpoch || !this.auth) return false;
        const mutationAtStart = this._mutationEpoch;
        const payloadObj = this.buildExportObject();
        if (
          this.lastSyncedSnapshot &&
          areSnapshotsEqualIgnoringExportedAt(payloadObj, this.lastSyncedSnapshot)
        ) {
          if (this._mutationEpoch === mutationAtStart) {
            this.hasPendingWrite = false;
          }
          continue;
        }
        const saved = await savePurchasesFile(
          authSnapshot,
          payloadObj,
          `Sync Purchase Tracker (${new Date().toISOString()})`,
          {
            expectedSha: this.lastSyncedSha,
            onConflict: async (remoteFile) => {
              if (epoch !== this._sessionEpoch || !this.auth) return null;
              const base = this.lastSyncedSnapshot;
              const local = this.buildExportObject();
              const merged = threeWayMerge(base, local, remoteFile.parsed);
              this.applyRawData(merged, { saveCache: true, replaceIcons: true });
              if (areSnapshotsEqualIgnoringExportedAt(merged, remoteFile.parsed)) {
                return { skip: true, finalData: remoteFile.parsed };
              }
              return merged;
            },
          }
        );
        this._saveLastSyncedState(saved.sha, saved.finalData || payloadObj);
        if (this._mutationEpoch === mutationAtStart) {
          this.hasPendingWrite = false;
        }
      }
      if (epoch !== this._sessionEpoch || !this.auth) return false;
      this.syncStatus = 'synced';
      this.syncError = null;
      this.lastSyncedAt = new Date().toISOString();
      localStorage.setItem(LAST_SYNC_KEY, this.lastSyncedAt);
      this.notify();
      return true;
    } catch (err) {
      if (epoch !== this._sessionEpoch || !this.auth) return false;
      this.hasPendingWrite = true;
      this.syncStatus = navigator.onLine ? 'error' : 'offline';
      this.syncError = err.message || 'Failed to save to GitHub.';
      this.notify();
      return false;
    } finally {
      this._isSaving = false;
    }
  }

  applyRawData(decoded, { saveCache = true, replaceIcons = false } = {}) {
    let newGroups = [];
    let newSubGroups = [];
    let newItems = [];
    let newCategories = [];
    let incomingRenames = {};
    let incomingRemovedDefaults = [];
    const newUnknownFields = {};
    if (replaceIcons) {
      this.customIcons = {};
    }

    if (Array.isArray(decoded)) {
      newItems = decoded.filter((x) => x && typeof x === 'object').map(parsePurchaseItem);
    } else if (decoded && typeof decoded === 'object') {
      const normalized = normalizeCategories(decoded);
      if (Array.isArray(normalized.groups)) {
        newGroups = normalized.groups
          .filter((x) => x && typeof x === 'object')
          .map(parsePurchaseGroup);
      }
      if (Array.isArray(normalized.subGroups)) {
        newSubGroups = normalized.subGroups
          .filter((x) => x && typeof x === 'object')
          .map(parseSubGroup);
      }
      if (Array.isArray(normalized.items)) {
        newItems = normalized.items
          .filter((x) => x && typeof x === 'object')
          .map(parsePurchaseItem);
      }
      if (Array.isArray(normalized.categories)) {
        newCategories = normalized.categories.map((c) => String(c)).filter(Boolean);
      }
      if (normalized.customCategoryIcons && typeof normalized.customCategoryIcons === 'object') {
        this.customIcons = { ...this.customIcons, ...normalized.customCategoryIcons };
      }
      if (normalized.categoryRenames && typeof normalized.categoryRenames === 'object') {
        for (const [k, v] of Object.entries(normalized.categoryRenames)) {
          const key = String(k ?? '').trim();
          const val = typeof v === 'string' ? v.trim() : '';
          if (key && val && key !== val) incomingRenames[key] = val;
        }
      }
      if (Array.isArray(normalized.removedDefaultCategories)) {
        incomingRemovedDefaults = Array.from(
          new Set(
            normalized.removedDefaultCategories.map((c) => String(c ?? '').trim()).filter(Boolean)
          )
        ).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      }
      const incomingCurrency =
        typeof normalized.currencySymbol === 'string' && normalized.currencySymbol.trim()
          ? normalized.currencySymbol.trim()
          : '₹';
      setCurrencySymbol(incomingCurrency);
      for (const [k, v] of Object.entries(normalized)) {
        if (!KNOWN_ROOT_KEYS.has(k) && v !== undefined) {
          newUnknownFields[k] = v;
        }
      }
    }

    this.unknownRootFields = newUnknownFields;
    this.categoryRenames = incomingRenames;
    this.removedDefaultCategories = incomingRemovedDefaults;

    // Ensure at least one regular group exists
    if (!newGroups.some((g) => !g.isTemplate)) {
      newGroups.unshift(createDefaultGroup());
    }

    // Merge categories with defaults, skipping renamed or removed default names
    const skipDefaults = new Set([
      ...Object.keys(this.categoryRenames),
      ...this.removedDefaultCategories,
    ]);
    const filteredDefaults = DEFAULT_CATEGORIES.filter((c) => !skipDefaults.has(c));
    const mergedCats = new Set([...filteredDefaults, ...newCategories]);
    if (mergedCats.size === 0) {
      mergedCats.add('Other');
    }

    const finalNormalized = normalizeCategories({
      categories: Array.from(mergedCats),
      items: newItems,
      ...(Object.keys(this.customIcons).length > 0 ? { customCategoryIcons: this.customIcons } : {}),
      ...(Object.keys(this.categoryRenames).length > 0 ? { categoryRenames: this.categoryRenames } : {}),
      ...(this.removedDefaultCategories.length > 0
        ? { removedDefaultCategories: this.removedDefaultCategories }
        : {}),
    });

    this.categories = sortCategoriesList(finalNormalized.categories || Array.from(mergedCats));
    this.groups = newGroups;
    this.subGroups = newSubGroups;
    this.items = (finalNormalized.items || newItems).map(parsePurchaseItem);
    if (finalNormalized.customCategoryIcons) {
      this.customIcons = { ...finalNormalized.customCategoryIcons };
    } else if (Object.keys(this.categoryRenames).length > 0) {
      this.customIcons = {};
    }

    // Pick active group
    const savedActiveGroupId = this.activeGroupId || localStorage.getItem(ACTIVE_GROUP_KEY);
    const regularGroups = this.getRegularGroups();
    const matchedGroup = regularGroups.find((g) => g.id === savedActiveGroupId);
    this.activeGroupId = matchedGroup ? matchedGroup.id : regularGroups[0]?.id || null;

    // Validate active sub-group
    if (this.activeSubGroupId) {
      const validSub = this.subGroups.find(
        (sg) => sg.id === this.activeSubGroupId && sg.groupId === this.activeGroupId
      );
      if (!validSub) this.activeSubGroupId = null;
    }

    if (saveCache) {
      this.saveToCache();
    }
  }

  buildExportObject() {
    const out = {
      app: APP_CONSTANTS.appName,
      version: APP_CONSTANTS.appVersion,
      exportedAt: toLocalIsoString(),
      groups: this.groups.map((g) => parsePurchaseGroup(g)),
      subGroups: this.subGroups.map((sg) => parseSubGroup(sg)),
      categories: [...this.categories],
      ...(Object.keys(this.customIcons).length > 0 ? { customCategoryIcons: { ...this.customIcons } } : {}),
      ...(Object.keys(this.categoryRenames).length > 0
        ? { categoryRenames: { ...this.categoryRenames } }
        : {}),
      ...(this.removedDefaultCategories.length > 0
        ? { removedDefaultCategories: [...this.removedDefaultCategories] }
        : {}),
      currencySymbol: getCurrencySymbol() || '₹',
      items: this.items.map((i) => serializePurchaseItem(i)),
    };
    for (const [k, v] of Object.entries(this.unknownRootFields || {})) {
      if (!KNOWN_ROOT_KEYS.has(k) && v !== undefined) {
        out[k] = v;
      }
    }
    return out;
  }

  createBackupJsonString() {
    return stringifyDartCompatibleJson(this.buildExportObject());
  }

  // ---------------------------------------------------------------------------
  // GETTERS & CALCULATIONS
  // ---------------------------------------------------------------------------

  getRegularGroups() {
    return sortPinnedAndCreated(this.groups.filter((g) => !g.isTemplate));
  }

  getTemplateGroups() {
    let templates = this.groups.filter((g) => g.isTemplate);
    if (templates.length === 0) {
      const def = createDefaultTemplateGroup();
      this.groups.push(def);
      templates = [def];
      this.scheduleSave();
    }
    return templates;
  }

  getTemplateItems(templateGroupId = null) {
    const tGroups = this.getTemplateGroups();
    const tGroupIds = new Set(tGroups.map((g) => g.id));
    const raw = this.items.filter((i) => tGroupIds.has(i.groupId));

    const uniqueMap = new Map();
    for (const item of raw) {
      const key = `${item.groupId}_${item.name.trim().toLowerCase()}_${item.plannedPrice}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, item);
      }
    }
    const deduped = Array.from(uniqueMap.values());
    if (templateGroupId) {
      return deduped.filter((i) => i.groupId === templateGroupId);
    }
    return deduped;
  }

  getActiveGroup() {
    const regular = this.getRegularGroups();
    return regular.find((g) => g.id === this.activeGroupId) || regular[0] || null;
  }

  getSubGroupsForGroup(groupId) {
    return sortPinnedAndCreated(this.subGroups.filter((sg) => sg.groupId === groupId));
  }

  getActiveSubGroup() {
    if (!this.activeSubGroupId || !this.activeGroupId) return null;
    return (
      this.subGroups.find(
        (sg) => sg.id === this.activeSubGroupId && sg.groupId === this.activeGroupId
      ) || null
    );
  }

  getGroupItems(groupId) {
    return this.items.filter((i) => i.groupId === groupId);
  }

  getEffectiveGroupItems() {
    const activeGroup = this.getActiveGroup();
    if (!activeGroup) return [];
    const groupItems = this.getGroupItems(activeGroup.id);
    const activeSub = this.getActiveSubGroup();
    if (!activeSub) return groupItems;
    return groupItems.filter((i) => i.subGroupId === activeSub.id);
  }

  computeFinancialMetrics({ groupId = undefined, subGroupId = undefined } = {}) {
    const activeGroup =
      groupId !== undefined
        ? this.groups.find((g) => g.id === groupId) || null
        : this.getActiveGroup();
    const activeSub =
      groupId !== undefined
        ? subGroupId
          ? this.subGroups.find((sg) => sg.id === subGroupId && sg.groupId === activeGroup?.id) || null
          : null
        : this.getActiveSubGroup();
    const subGroups = activeGroup ? this.getSubGroupsForGroup(activeGroup.id) : [];
    const groupItems = activeGroup ? this.getGroupItems(activeGroup.id) : [];
    const effectiveItems = activeSub
      ? groupItems.filter((i) => i.subGroupId === activeSub.id)
      : groupItems;

    let itemsPlannedTotal = 0;
    let itemsPlannedRemaining = 0;
    let unplannedSpent = 0;
    let itemsOverSpentTotal = 0;
    let itemsSavedTotal = 0;
    let totalActualSpent = 0;
    let totalSaved = 0;
    let purchasedCount = 0;

    for (const item of effectiveItems) {
      const planned = getItemPlannedTotal(item);
      const actual = getItemActualTotal(item);
      const purchasedQty = getItemPurchasedQuantity(item);
      const completed = Boolean(item.isCompleted);
      const hasAnyBought = purchasedQty > 0 || completed;

      itemsPlannedTotal += planned;

      if (!completed) {
        const unboughtQty = item.quantity - purchasedQty;
        if (unboughtQty > 0) {
          itemsPlannedRemaining += unboughtQty * item.plannedPrice;
        }
      }

      if (hasAnyBought) {
        purchasedCount++;
        totalActualSpent += actual;

        if (planned === 0 && actual > 0) {
          unplannedSpent += actual;
        }
        if (actual > planned) {
          itemsOverSpentTotal += actual - planned;
        }
      }

      if (isItemPurchased(item)) {
        totalSaved += planned - actual;
        if (planned > actual) {
          itemsSavedTotal += planned - actual;
        }
      }
    }

    let effectiveGroupBudget = itemsPlannedTotal;
    if (activeSub) {
      if (activeSub.targetBudget != null && activeSub.targetBudget > 0) {
        effectiveGroupBudget = activeSub.targetBudget;
      } else {
        effectiveGroupBudget = itemsPlannedTotal;
      }
    } else if (activeGroup) {
      if (activeGroup.targetBudget != null && activeGroup.targetBudget > 0) {
        effectiveGroupBudget = activeGroup.targetBudget;
      } else if (subGroups.length > 0) {
        let totalBudget = 0;
        for (const sg of subGroups) {
          const sgItems = groupItems.filter((i) => i.subGroupId === sg.id);
          const sgPlanned = sgItems.reduce((s, i) => s + getItemPlannedTotal(i), 0);
          totalBudget +=
            sg.targetBudget != null && sg.targetBudget > 0 ? sg.targetBudget : sgPlanned;
        }
        const unassignedPlanned = groupItems
          .filter((i) => !i.subGroupId)
          .reduce((s, i) => s + getItemPlannedTotal(i), 0);
        effectiveGroupBudget = totalBudget + unassignedPlanned;
      }
    }

    const remainingBudget = effectiveGroupBudget - totalActualSpent;

    return {
      itemsPlannedTotal,
      itemsPlannedRemaining,
      unplannedSpent,
      itemsOverSpentTotal,
      itemsSavedTotal,
      effectiveGroupBudget,
      totalActualSpent,
      totalSaved,
      remainingBudget,
      purchasedCount,
      totalCount: effectiveItems.length,
    };
  }

  getFilteredAndSortedItems() {
    const effective = this.getEffectiveGroupItems();
    const q = this.searchQuery.trim().toLowerCase();

    const filtered = effective.filter((item) => {
      if (q) {
        const matchName = item.name.toLowerCase().includes(q);
        const matchCat = item.category.toLowerCase().includes(q);
        const matchNotes = item.notes && item.notes.toLowerCase().includes(q);
        if (!matchName && !matchCat && !matchNotes) return false;
      }

      if (this.selectedCategory !== CATEGORY_ALL && item.category !== this.selectedCategory) {
        return false;
      }

      const itemBought = getItemPurchasedQuantity(item) > 0 || Boolean(item.isCompleted);
      if (this.statusFilter === 'purchased' && !itemBought) return false;
      if (this.statusFilter === 'pending' && itemBought) return false;

      return true;
    });

    filtered.sort((a, b) => {
      let comp = 0;
      switch (this.sortOption) {
        case 'name':
          comp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
          break;
        case 'price':
          comp = getItemEffectiveTotal(a) - getItemEffectiveTotal(b);
          break;
        case 'status': {
          const aDone = isItemPurchased(a);
          const bDone = isItemPurchased(b);
          if (aDone === bDone) {
            comp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
          } else {
            comp = aDone ? 1 : -1;
          }
          break;
        }
        case 'date': {
          const getLatestTs = (item) => {
            if (Array.isArray(item.purchaseDates) && item.purchaseDates.length > 0) {
              let latest = -Infinity;
              for (const ds of item.purchaseDates) {
                const t = new Date(ds).getTime();
                if (!Number.isNaN(t) && t > latest) latest = t;
              }
              if (latest !== -Infinity) return latest;
            }
            if (item.datePurchased) {
              const t = new Date(item.datePurchased).getTime();
              if (!Number.isNaN(t)) return t;
            }
            return null;
          };
          const aTs = getLatestTs(a);
          const bTs = getLatestTs(b);
          if (aTs === null && bTs === null) {
            return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
          }
          if (aTs === null) return 1;
          if (bTs === null) return -1;
          if (aTs === bTs) {
            return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
          }
          return this.isSortAscending ? aTs - bTs : bTs - aTs;
        }
      }
      return this.isSortAscending ? comp : -comp;
    });

    return filtered;
  }

  getRegularItems() {
    const templateIds = new Set(
      this.groups.filter((g) => g.isTemplate).map((g) => g.id)
    );
    return this.items.filter((i) => !templateIds.has(i.groupId));
  }

  getAvailableExpenseYears({ groupId = null, subGroupId = null } = {}) {
    const years = new Set([new Date().getFullYear()]);
    for (const item of this.getRegularItems()) {
      if (groupId && item.groupId !== groupId) continue;
      if (subGroupId && item.subGroupId !== subGroupId) continue;
      for (const ds of item.purchaseDates) {
        const d = new Date(ds);
        if (!Number.isNaN(d.getTime())) {
          years.add(d.getFullYear());
        }
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }

  getYearlyExpenseStats(year = new Date().getFullYear(), { groupId = null, subGroupId = null } = {}) {
    const monthly = Array.from({ length: 12 }, (_, m) => ({
      month: m,
      spent: 0,
      count: 0,
      cumulativeSpent: 0,
    }));
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayOfWeek = dayNames.map((label) => ({ label, spent: 0, count: 0 }));
    const catMap = new Map();

    let totalSpent = 0;
    let purchasesCount = 0;

    for (const item of this.getRegularItems()) {
      if (groupId && item.groupId !== groupId) continue;
      if (subGroupId && item.subGroupId !== subGroupId) continue;
      for (let i = 0; i < item.purchaseDates.length; i++) {
        const d = new Date(item.purchaseDates[i]);
        if (Number.isNaN(d.getTime()) || d.getFullYear() !== year) continue;
        const unitCost = getUnitPriceAt(item, i);
        const m = d.getMonth();
        const wd = d.getDay() === 0 ? 6 : d.getDay() - 1;

        totalSpent += unitCost;
        purchasesCount++;
        monthly[m].spent += unitCost;
        monthly[m].count++;
        dayOfWeek[wd].spent += unitCost;
        dayOfWeek[wd].count++;

        const cat = item.category || 'Other';
        const prev = catMap.get(cat) || { category: cat, spent: 0, count: 0 };
        prev.spent += unitCost;
        prev.count++;
        catMap.set(cat, prev);
      }
    }

    let running = 0;
    for (const entry of monthly) {
      running += entry.spent;
      entry.cumulativeSpent = running;
    }

    const categoryTotals = Array.from(catMap.values()).sort((a, b) => b.spent - a.spent);
    const activeMonths = monthly.filter((m) => m.spent > 0).length;
    const peakMonth = monthly.reduce(
      (best, cur) => (cur.spent > best.spent ? cur : best),
      monthly[0]
    );

    return {
      year,
      totalSpent,
      purchasesCount,
      activeMonths,
      avgActiveMonthSpent: activeMonths > 0 ? totalSpent / activeMonths : 0,
      peakMonth,
      monthly,
      dayOfWeek,
      categoryTotals,
    };
  }

  // ---------------------------------------------------------------------------
  // MUTATIONS
  // ---------------------------------------------------------------------------

  selectGroup(groupId) {
    this.activeGroupId = groupId;
    this.activeSubGroupId = null;
    localStorage.setItem(ACTIVE_GROUP_KEY, groupId);
    this.notify();
  }

  selectSubGroup(subGroupId) {
    this.activeSubGroupId = subGroupId;
    this.notify();
  }

  addGroup({ name, description, targetBudget }) {
    const newGroup = parsePurchaseGroup({
      id: Date.now().toString(),
      name: name.trim(),
      description: description?.trim() || null,
      targetBudget: targetBudget ?? null,
      isTemplate: false,
      isPinned: false,
      createdAt: toLocalIsoString(),
    });
    this.groups.push(newGroup);
    this.activeGroupId = newGroup.id;
    this.activeSubGroupId = null;
    this.scheduleSave();
    this.notify();
    return newGroup;
  }

  updateGroup(groupId, patch) {
    const idx = this.groups.findIndex((g) => g.id === groupId);
    if (idx === -1) return null;
    this.groups[idx] = parsePurchaseGroup({ ...this.groups[idx], ...patch });
    this.scheduleSave();
    this.notify();
    return this.groups[idx];
  }

  togglePinGroup(groupId) {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) return null;
    return this.updateGroup(groupId, { isPinned: !group.isPinned });
  }

  deleteGroup(groupId) {
    this.groups = this.groups.filter((g) => g.id !== groupId);
    this.items = this.items.filter((i) => i.groupId !== groupId);
    this.subGroups = this.subGroups.filter((sg) => sg.groupId !== groupId);

    if (this.activeGroupId === groupId) {
      const reg = this.getRegularGroups();
      this.activeGroupId = reg[0]?.id || null;
      this.activeSubGroupId = null;
    }
    this.scheduleSave();
    this.notify();
  }

  moveGroupToParent(sourceGroupId, targetGroupId) {
    const source = this.groups.find((g) => g.id === sourceGroupId);
    const target = this.groups.find((g) => g.id === targetGroupId);
    if (!source || !target) return;

    const newSub = parseSubGroup({
      id: source.id,
      groupId: targetGroupId,
      name: source.name,
      targetBudget: source.targetBudget,
      isPinned: false,
      createdAt: toLocalIsoString(),
    });
    this.subGroups.push(newSub);

    this.items = this.items.map((item) => {
      if (item.groupId === sourceGroupId) {
        return parsePurchaseItem({
          ...item,
          groupId: targetGroupId,
          subGroupId: newSub.id,
        });
      }
      return item;
    });

    this.groups = this.groups.filter((g) => g.id !== sourceGroupId);
    this.activeGroupId = targetGroupId;
    this.activeSubGroupId = null;
    this.scheduleSave();
    this.notify();
  }

  addSubGroup({ groupId, name, targetBudget }) {
    const newSg = parseSubGroup({
      id: Date.now().toString(),
      groupId,
      name: name.trim(),
      targetBudget: targetBudget ?? null,
      isPinned: false,
      createdAt: toLocalIsoString(),
    });
    this.subGroups.push(newSg);
    this.activeSubGroupId = newSg.id;
    this.scheduleSave();
    this.notify();
    return newSg;
  }

  updateSubGroup(subGroupId, patch) {
    const idx = this.subGroups.findIndex((sg) => sg.id === subGroupId);
    if (idx === -1) return null;
    this.subGroups[idx] = parseSubGroup({ ...this.subGroups[idx], ...patch });
    this.scheduleSave();
    this.notify();
    return this.subGroups[idx];
  }

  togglePinSubGroup(subGroupId) {
    const sg = this.subGroups.find((s) => s.id === subGroupId);
    if (!sg) return null;
    return this.updateSubGroup(subGroupId, { isPinned: !sg.isPinned });
  }

  deleteSubGroup(subGroupId) {
    this.subGroups = this.subGroups.filter((sg) => sg.id !== subGroupId);
    this.items = this.items.filter((i) => i.subGroupId !== subGroupId);
    if (this.activeSubGroupId === subGroupId) {
      this.activeSubGroupId = null;
    }
    this.scheduleSave();
    this.notify();
  }

  upsertItem(itemData, existingId = null) {
    const normalized = parsePurchaseItem(itemData);
    if (existingId) {
      const idx = this.items.findIndex((i) => i.id === existingId);
      if (idx !== -1) {
        this.items[idx] = normalized;
      } else {
        this.items.push(normalized);
      }
    } else {
      this.items.push(normalized);
    }
    this.scheduleSave();
    this.notify();
    return normalized;
  }

  deleteItem(itemId) {
    this.items = this.items.filter((i) => i.id !== itemId);
    this.scheduleSave();
    this.notify();
  }

  toggleItemPurchased(itemId) {
    const idx = this.items.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    const item = this.items[idx];
    const isNowPurchased = !isItemPurchased(item);
    let newDates = [...item.purchaseDates];
    if (isNowPurchased && newDates.length === 0) {
      const nowIso = toLocalIsoString();
      newDates = Array.from({ length: item.quantity }, () => nowIso);
    }
    this.items[idx] = parsePurchaseItem({
      ...item,
      purchaseDates: newDates,
      isCompleted: isNowPurchased,
      isPurchased: isNowPurchased,
    });
    this.scheduleSave();
    this.notify();
  }

  addUnitBoughtToday(itemId) {
    const idx = this.items.findIndex((i) => i.id === itemId);
    if (idx === -1) return null;
    const item = this.items[idx];
    if (isItemPurchased(item) || getItemPurchasedQuantity(item) >= item.quantity) {
      return null;
    }
    const newDates = [...item.purchaseDates, toLocalIsoString()];
    const allUnitsDone = newDates.length >= item.quantity;
    this.items[idx] = parsePurchaseItem({
      ...item,
      purchaseDates: newDates,
      isCompleted: allUnitsDone ? true : item.isCompleted,
    });
    this.scheduleSave();
    this.notify();
    return this.items[idx];
  }

  // Templates
  addTemplateGroup(name) {
    const newGroup = parsePurchaseGroup({
      id: `template_${Date.now()}`,
      name: name.trim(),
      description: 'Custom master template',
      isTemplate: true,
      createdAt: toLocalIsoString(),
    });
    this.groups.push(newGroup);
    this.scheduleSave();
    this.notify();
    return newGroup;
  }

  addTemplateItem(templateGroupId, itemData) {
    const newItem = parsePurchaseItem({
      id: `${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      groupId: templateGroupId,
      name: itemData.name.trim(),
      quantity: itemData.quantity,
      plannedPrice: itemData.plannedPrice,
      category: itemData.category,
      notes: itemData.notes?.trim() || null,
    });
    this.items.push(newItem);
    this.scheduleSave();
    this.notify();
    return newItem;
  }

  copyTemplateItemsToGroup(itemsToCopy, targetGroupId, targetSubGroupId) {
    const existingNames = new Set(
      this.items
        .filter((i) => i.groupId === targetGroupId && (i.subGroupId ?? null) === (targetSubGroupId ?? null))
        .map((i) => i.name.trim().toLowerCase())
    );

    const nonDuplicates = itemsToCopy.filter(
      (item) => !existingNames.has(item.name.trim().toLowerCase())
    );
    const skippedCount = itemsToCopy.length - nonDuplicates.length;

    const baseTs = Date.now();
    const addedIds = [];
    const copied = nonDuplicates.map((item, idx) => {
      const id = `${baseTs}_${idx}_${Math.floor(Math.random() * 1000)}`;
      addedIds.push(id);
      return parsePurchaseItem({
        ...item,
        id,
        groupId: targetGroupId,
        subGroupId: targetSubGroupId ?? null,
        purchaseDates: [],
        unitActualPrices: [],
        actualPrice: null,
        isCompleted: false,
        isPurchased: false,
      });
    });

    if (copied.length > 0) {
      this.items.push(...copied);
      this.scheduleSave();
      this.notify();
    }

    return { addedIds, copiedCount: copied.length, skippedCount };
  }

  removeItemsByIds(ids) {
    const idSet = new Set(ids);
    this.items = this.items.filter((i) => !idSet.has(i.id));
    this.scheduleSave();
    this.notify();
  }

  // Categories
  addCategory(name) {
    const clean = String(name ?? '').trim();
    if (!clean) return;
    if (!this.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      this.categories = [...this.categories, clean];
    }
    if (Object.prototype.hasOwnProperty.call(this.categoryRenames, clean)) {
      const next = { ...this.categoryRenames };
      delete next[clean];
      this.categoryRenames = next;
    }
    this.removedDefaultCategories = this.removedDefaultCategories.filter((c) => c !== clean);
    this.scheduleSave();
    this.notify();
  }

  renameCategory(oldName, newName) {
    const cleanOld = String(oldName ?? '').trim();
    const cleanNew = String(newName ?? '').trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

    this.categories = this.categories.map((c) => (c === cleanOld ? cleanNew : c));

    const updatedRenames = {};
    for (const [k, v] of Object.entries(this.categoryRenames)) {
      const target = v === cleanOld ? cleanNew : v;
      if (k !== cleanNew && k !== target) {
        updatedRenames[k] = target;
      }
    }
    updatedRenames[cleanOld] = cleanNew;
    delete updatedRenames[cleanNew];
    this.categoryRenames = updatedRenames;

    const removedSet = new Set(this.removedDefaultCategories);
    if (DEFAULT_CATEGORIES.includes(cleanOld)) {
      removedSet.add(cleanOld);
    }
    removedSet.delete(cleanNew);
    this.removedDefaultCategories = Array.from(removedSet).sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase())
    );

    if (Object.prototype.hasOwnProperty.call(this.customIcons, cleanOld)) {
      this.customIcons[cleanNew] = this.customIcons[cleanOld];
      delete this.customIcons[cleanOld];
    }

    this.items = this.items.map((item) =>
      item.category === cleanOld ? parsePurchaseItem({ ...item, category: cleanNew }) : item
    );

    if (this.selectedCategory === cleanOld) {
      this.selectedCategory = cleanNew;
    } else if (
      this.selectedCategory !== CATEGORY_ALL &&
      !this.categories.includes(this.selectedCategory)
    ) {
      this.selectedCategory = CATEGORY_ALL;
    }

    this.scheduleSave();
    this.notify();
  }

  deleteCategory(catName, explicitFallback = null) {
    const clean = String(catName ?? '').trim();
    if (!clean || this.categories.length <= 1) return;

    const remaining = this.categories.filter((c) => c !== clean);
    const fallback =
      explicitFallback ||
      (remaining.includes('Other') ? 'Other' : remaining[0] || 'Other');
    this.categories = remaining;

    const updatedRenames = {};
    for (const [k, v] of Object.entries(this.categoryRenames)) {
      const target = v === clean ? fallback : v;
      if (k !== fallback && k !== target) {
        updatedRenames[k] = target;
      }
    }
    if (clean !== fallback) {
      updatedRenames[clean] = fallback;
    }
    delete updatedRenames[fallback];
    this.categoryRenames = updatedRenames;

    const removedSet = new Set(this.removedDefaultCategories);
    if (DEFAULT_CATEGORIES.includes(clean)) {
      removedSet.add(clean);
    }
    removedSet.delete(fallback);
    this.removedDefaultCategories = Array.from(removedSet).sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase())
    );

    if (Object.prototype.hasOwnProperty.call(this.customIcons, clean)) {
      delete this.customIcons[clean];
    }

    this.items = this.items.map((item) =>
      item.category === clean ? parsePurchaseItem({ ...item, category: fallback }) : item
    );

    if (this.selectedCategory !== CATEGORY_ALL && !this.categories.includes(this.selectedCategory)) {
      this.selectedCategory = CATEGORY_ALL;
    }

    this.scheduleSave();
    this.notify();
  }

  resetCategories() {
    this.categories = sortCategoriesList(DEFAULT_CATEGORIES);
    this.removedDefaultCategories = [];
    const nextRenames = {};
    for (const [k, v] of Object.entries(this.categoryRenames)) {
      if (!DEFAULT_CATEGORIES.includes(k)) {
        nextRenames[k] = v;
      }
    }
    this.categoryRenames = nextRenames;
    if (this.selectedCategory !== CATEGORY_ALL && !this.categories.includes(this.selectedCategory)) {
      this.selectedCategory = CATEGORY_ALL;
    }
    this.scheduleSave();
    this.notify();
  }

  setCategories(updatedCategories, oldName = null, newName = null, { mode = null } = {}) {
    if (mode === 'rename' && oldName && newName) {
      this.renameCategory(oldName, newName);
      return;
    }
    if (mode === 'delete' && oldName) {
      this.deleteCategory(oldName, newName);
      return;
    }
    this.categories = [...updatedCategories];
    if (oldName && newName) {
      const updatedRenames = {};
      for (const [k, v] of Object.entries(this.categoryRenames)) {
        const target = v === oldName ? newName : v;
        if (k !== newName && k !== target) {
          updatedRenames[k] = target;
        }
      }
      if (oldName !== newName) {
        updatedRenames[oldName] = newName;
      }
      delete updatedRenames[newName];
      this.categoryRenames = updatedRenames;

      const removedSet = new Set(this.removedDefaultCategories);
      if (DEFAULT_CATEGORIES.includes(oldName)) removedSet.add(oldName);
      removedSet.delete(newName);
      this.removedDefaultCategories = Array.from(removedSet).sort((a, b) =>
        a.toLowerCase().localeCompare(b.toLowerCase())
      );

      this.items = this.items.map((item) =>
        item.category === oldName ? parsePurchaseItem({ ...item, category: newName }) : item
      );
      if (this.categories.includes(newName) && !this.categories.includes(oldName)) {
        if (Object.prototype.hasOwnProperty.call(this.customIcons, oldName)) {
          this.customIcons[newName] = this.customIcons[oldName];
          delete this.customIcons[oldName];
        }
      }
    }
    if (this.selectedCategory !== CATEGORY_ALL && !this.categories.includes(this.selectedCategory)) {
      this.selectedCategory = CATEGORY_ALL;
    }
    this.scheduleSave();
    this.notify();
  }

  setCategoryIcon(category, iconKey) {
    this.customIcons[category] = iconKey;
    localStorage.setItem(CUSTOM_ICONS_KEY, JSON.stringify(this.customIcons));
    this.scheduleSave();
    this.notify();
  }

  // Settings
  setCurrency(symbol) {
    setCurrencySymbol(symbol);
    localStorage.setItem(CURRENCY_KEY, symbol);
    this.scheduleSave();
    this.notify();
  }

  setThemeMode(mode) {
    this.themeMode = mode;
    localStorage.setItem(THEME_KEY, mode);
    this.notify();
  }

  // ---------------------------------------------------------------------------
  // BACKUP & RESTORE (JSON & CSV)
  // ---------------------------------------------------------------------------

  restoreFromRawJson(jsonString, { merge = false } = {}) {
    let decoded;
    try {
      decoded = JSON.parse(jsonString);
    } catch {
      return false;
    }

    let newGroups = [];
    let newSubGroups = [];
    let newItems = [];
    let newCategories = [];
    let incomingRenames = {};
    let incomingRemovedDefaults = [];
    let normalizedDecoded = decoded;

    if (Array.isArray(decoded)) {
      newItems = decoded.filter((x) => x && typeof x === 'object').map(parsePurchaseItem);
    } else if (decoded && typeof decoded === 'object') {
      normalizedDecoded = normalizeCategories(decoded);
      if (Array.isArray(normalizedDecoded.groups)) {
        newGroups = normalizedDecoded.groups
          .filter((x) => x && typeof x === 'object')
          .map(parsePurchaseGroup);
      }
      if (Array.isArray(normalizedDecoded.subGroups)) {
        newSubGroups = normalizedDecoded.subGroups
          .filter((x) => x && typeof x === 'object')
          .map(parseSubGroup);
      }
      if (Array.isArray(normalizedDecoded.items)) {
        newItems = normalizedDecoded.items
          .filter((x) => x && typeof x === 'object')
          .map(parsePurchaseItem);
      }
      if (Array.isArray(normalizedDecoded.categories)) {
        newCategories = normalizedDecoded.categories.map((c) => String(c)).filter(Boolean);
      }
      if (normalizedDecoded.categoryRenames && typeof normalizedDecoded.categoryRenames === 'object') {
        for (const [k, v] of Object.entries(normalizedDecoded.categoryRenames)) {
          const key = String(k ?? '').trim();
          const val = typeof v === 'string' ? v.trim() : '';
          if (key && val && key !== val) incomingRenames[key] = val;
        }
      }
      if (Array.isArray(normalizedDecoded.removedDefaultCategories)) {
        incomingRemovedDefaults = normalizedDecoded.removedDefaultCategories
          .map((c) => String(c ?? '').trim())
          .filter(Boolean);
      }
    } else {
      return false;
    }

    if (
      newGroups.length === 0 &&
      newSubGroups.length === 0 &&
      newItems.length === 0 &&
      newCategories.length === 0
    ) {
      return false;
    }

    if (merge) {
      const existingGroups = [...this.groups];
      const existingSubGroups = [...this.subGroups];
      const existingItems = [...this.items];
      const existingCategories = [...this.categories];

      const groupIdMap = {};
      const baseTs = Date.now();

      newGroups.forEach((newG, i) => {
        const cleanName = newG.name.trim().toLowerCase();
        const match = existingGroups.find(
          (g) => Boolean(g.isTemplate) === Boolean(newG.isTemplate) && g.name.trim().toLowerCase() === cleanName
        );
        if (match) {
          groupIdMap[newG.id] = match.id;
        } else {
          const fresh = parsePurchaseGroup({
            ...newG,
            id: `group_${baseTs}_${i}`,
          });
          existingGroups.push(fresh);
          groupIdMap[newG.id] = fresh.id;
        }
      });

      const subGroupIdMap = {};
      newSubGroups.forEach((newSg, i) => {
        const cleanName = newSg.name.trim().toLowerCase();
        const targetGroupId = groupIdMap[newSg.groupId] || newSg.groupId;
        const match = existingSubGroups.find(
          (sg) => sg.groupId === targetGroupId && sg.name.trim().toLowerCase() === cleanName
        );
        if (match) {
          subGroupIdMap[newSg.id] = match.id;
        } else {
          const fresh = parseSubGroup({
            ...newSg,
            id: `subgroup_${baseTs}_${i}`,
            groupId: targetGroupId,
          });
          existingSubGroups.push(fresh);
          subGroupIdMap[newSg.id] = fresh.id;
        }
      });

      const existingKeys = new Set(
        existingItems.map(
          (i) => `${i.groupId}_${i.subGroupId ?? 'null'}_${i.name.trim().toLowerCase()}`
        )
      );

      newItems.forEach((newItem, i) => {
        const targetGroupId = groupIdMap[newItem.groupId] || newItem.groupId;
        const targetSubGroupId = newItem.subGroupId
          ? subGroupIdMap[newItem.subGroupId] || newItem.subGroupId
          : null;
        const key = `${targetGroupId}_${targetSubGroupId ?? 'null'}_${newItem.name.trim().toLowerCase()}`;
        if (!existingKeys.has(key)) {
          const fresh = parsePurchaseItem({
            ...newItem,
            id: `item_${baseTs}_${i}`,
            groupId: targetGroupId,
            subGroupId: targetSubGroupId,
          });
          existingItems.push(fresh);
          existingKeys.add(key);
        }
      });

      const mergedCats = sortCategoriesList(
        Array.from(new Set([...existingCategories, ...newCategories]))
      );
      const mergedRenames = { ...incomingRenames, ...this.categoryRenames };
      const mergedRemoved = Array.from(
        new Set([...this.removedDefaultCategories, ...incomingRemovedDefaults])
      ).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      let mergedIcons = { ...this.customIcons };

      if (normalizedDecoded && !Array.isArray(normalizedDecoded) && typeof normalizedDecoded === 'object') {
        if (
          normalizedDecoded.customCategoryIcons &&
          typeof normalizedDecoded.customCategoryIcons === 'object'
        ) {
          mergedIcons = { ...mergedIcons, ...normalizedDecoded.customCategoryIcons };
        }
        for (const [k, v] of Object.entries(normalizedDecoded)) {
          if (!KNOWN_ROOT_KEYS.has(k) && v !== undefined) {
            this.unknownRootFields[k] = v;
          }
        }
      }

      const postMerged = normalizeCategories({
        items: existingItems,
        categories: mergedCats,
        ...(Object.keys(mergedIcons).length > 0 ? { customCategoryIcons: mergedIcons } : {}),
        ...(Object.keys(mergedRenames).length > 0 ? { categoryRenames: mergedRenames } : {}),
        ...(mergedRemoved.length > 0 ? { removedDefaultCategories: mergedRemoved } : {}),
      });

      this.groups = existingGroups;
      this.subGroups = existingSubGroups;
      this.items = (postMerged.items || existingItems).map(parsePurchaseItem);
      this.categories = postMerged.categories || mergedCats;
      this.categoryRenames = postMerged.categoryRenames || {};
      this.removedDefaultCategories = postMerged.removedDefaultCategories || [];
      this.customIcons = postMerged.customCategoryIcons || {};
    } else {
      this.applyRawData(normalizedDecoded, { saveCache: false, replaceIcons: true });
    }

    this.scheduleSave({ immediate: true });
    this.notify();
    return true;
  }

  createCsvString() {
    const headers = [
      'Group',
      'SubGroup',
      'Item Name',
      'Category',
      'Quantity',
      'Planned Price',
      'Planned Total',
      'Purchased Qty',
      'Actual Price',
      'Actual Total',
      'Status',
      'Purchase Dates',
      'Notes',
    ];

    const escapeCsv = (val) => {
      const str = val === null || val === undefined ? '' : String(val);
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const groupMap = new Map(this.groups.map((g) => [g.id, g.name]));
    const subMap = new Map(this.subGroups.map((sg) => [sg.id, sg.name]));

    const rows = this.items.map((item) => {
      const groupName = groupMap.get(item.groupId) || item.groupId;
      const subName = item.subGroupId ? subMap.get(item.subGroupId) || '' : '';
      const purchasedQty = getItemPurchasedQuantity(item);
      const status = isItemPurchased(item)
        ? 'Purchased'
        : purchasedQty > 0
        ? `Partial (${purchasedQty}/${item.quantity})`
        : 'Pending';
      return [
        groupName,
        subName,
        item.name,
        item.category,
        item.quantity,
        item.plannedPrice,
        getItemPlannedTotal(item),
        purchasedQty,
        item.actualPrice ?? '',
        getItemActualTotal(item),
        status,
        item.purchaseDates.join('; '),
        item.notes ?? '',
      ]
        .map(escapeCsv)
        .join(',');
    });

    return '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  }

  importFromCsv(csvText, { merge = true } = {}) {
    const cleanText = csvText.replace(/^\uFEFF/, '');
    const rows = parseCsvRows(cleanText);
    if (rows.length < 2) return false;

    const header = rows[0].map((h) => h.trim().toLowerCase());
    const colIdx = (names) => header.findIndex((h) => names.includes(h));

    const idxName = colIdx(['item name', 'name', 'item']);
    if (idxName === -1) return false;

    const idxGroup = colIdx(['group', 'group name']);
    const idxSub = colIdx(['subgroup', 'sub-group', 'month']);
    const idxCat = colIdx(['category']);
    const idxQty = colIdx(['quantity', 'qty']);
    const idxPlanned = colIdx(['planned price', 'price']);
    const idxActual = colIdx(['actual price']);
    const idxStatus = colIdx(['status']);
    const idxDates = colIdx(['purchase dates', 'dates', 'datepurchased']);
    const idxNotes = colIdx(['notes']);

    const newGroups = merge ? [...this.groups] : [];
    const newSubGroups = merge ? [...this.subGroups] : [];
    const newItems = merge ? [...this.items] : [];
    if (!merge) {
      this.categoryRenames = {};
      this.removedDefaultCategories = [];
    }
    const skipDefaults = new Set([
      ...Object.keys(this.categoryRenames),
      ...this.removedDefaultCategories,
    ]);
    const catSet = new Set(
      merge ? this.categories : DEFAULT_CATEGORIES.filter((c) => !skipDefaults.has(c))
    );

    const baseTs = Date.now();
    let counter = 0;

    const ensureGroup = (groupName) => {
      const clean = (groupName || '').trim();
      if (!clean) {
        if (!newGroups.some((g) => !g.isTemplate)) {
          newGroups.unshift(createDefaultGroup());
        }
        return newGroups.find((g) => !g.isTemplate).id;
      }
      const found = newGroups.find(
        (g) => !g.isTemplate && g.name.trim().toLowerCase() === clean.toLowerCase()
      );
      if (found) return found.id;
      const created = parsePurchaseGroup({
        id: `group_csv_${baseTs}_${counter++}`,
        name: clean,
        createdAt: toLocalIsoString(),
      });
      newGroups.push(created);
      return created.id;
    };

    const ensureSubGroup = (groupId, subName) => {
      const clean = (subName || '').trim();
      if (!clean) return null;
      const found = newSubGroups.find(
        (sg) => sg.groupId === groupId && sg.name.trim().toLowerCase() === clean.toLowerCase()
      );
      if (found) return found.id;
      const created = parseSubGroup({
        id: `sg_csv_${baseTs}_${counter++}`,
        groupId,
        name: clean,
        createdAt: toLocalIsoString(),
      });
      newSubGroups.push(created);
      return created.id;
    };

    const existingKeys = new Set(
      newItems.map((i) => `${i.groupId}_${i.subGroupId ?? 'null'}_${i.name.trim().toLowerCase()}`)
    );

    let importedCount = 0;
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const name = (row[idxName] || '').trim();
      if (!name) continue;

      const groupId = ensureGroup(idxGroup !== -1 ? row[idxGroup] : '');
      const subGroupId = idxSub !== -1 ? ensureSubGroup(groupId, row[idxSub]) : null;
      const category = (idxCat !== -1 && row[idxCat]?.trim()) || 'Other';
      catSet.add(category);

      const qty = Math.max(1, parseInt(idxQty !== -1 ? row[idxQty] : '1', 10) || 1);
      const plannedPrice = Math.max(0, parseFloat(idxPlanned !== -1 ? row[idxPlanned] : '0') || 0);
      const actualRaw = idxActual !== -1 ? (row[idxActual] || '').trim() : '';
      const actualPrice = actualRaw !== '' && !Number.isNaN(Number(actualRaw)) ? Number(actualRaw) : null;

      const statusStr = idxStatus !== -1 ? (row[idxStatus] || '').trim().toLowerCase() : '';
      const datesRaw = idxDates !== -1 ? (row[idxDates] || '').trim() : '';
      let purchaseDates = [];
      if (datesRaw) {
        purchaseDates = datesRaw
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => {
            const d = new Date(s);
            if (Number.isNaN(d.getTime())) return null;
            return s.includes('T') ? s : toLocalIsoString(d);
          })
          .filter(Boolean);
      }
      const isCompleted = statusStr === 'purchased' || statusStr === 'true';
      if (isCompleted && purchaseDates.length === 0) {
        const nowIso = toLocalIsoString();
        purchaseDates = Array.from({ length: qty }, () => nowIso);
      }

      const key = `${groupId}_${subGroupId ?? 'null'}_${name.toLowerCase()}`;
      if (!existingKeys.has(key)) {
        newItems.push(
          parsePurchaseItem({
            id: `item_csv_${baseTs}_${counter++}`,
            groupId,
            subGroupId,
            name,
            quantity: qty,
            plannedPrice,
            actualPrice,
            category,
            purchaseDates,
            isCompleted,
            notes: idxNotes !== -1 ? (row[idxNotes] || '').trim() || null : null,
          })
        );
        existingKeys.add(key);
        importedCount++;
      }
    }

    if (importedCount === 0 && !merge) return false;

    const normalizedCsv = normalizeCategories({
      items: newItems,
      categories: Array.from(catSet),
      ...(Object.keys(this.customIcons).length > 0 ? { customCategoryIcons: this.customIcons } : {}),
      ...(Object.keys(this.categoryRenames).length > 0 ? { categoryRenames: this.categoryRenames } : {}),
      ...(this.removedDefaultCategories.length > 0
        ? { removedDefaultCategories: this.removedDefaultCategories }
        : {}),
    });

    this.groups = newGroups;
    this.subGroups = newSubGroups;
    this.items = (normalizedCsv.items || newItems).map(parsePurchaseItem);
    this.categories = sortCategoriesList(normalizedCsv.categories || Array.from(catSet));
    this.categoryRenames = normalizedCsv.categoryRenames || {};
    this.removedDefaultCategories = normalizedCsv.removedDefaultCategories || [];
    if (normalizedCsv.customCategoryIcons) {
      this.customIcons = { ...normalizedCsv.customCategoryIcons };
    }
    const reg = this.getRegularGroups();
    if (!reg.some((g) => g.id === this.activeGroupId)) {
      this.activeGroupId = reg[0]?.id || null;
      this.activeSubGroupId = null;
    }

    this.scheduleSave({ immediate: true });
    this.notify();
    return true;
  }
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export const store = new AppStore();
