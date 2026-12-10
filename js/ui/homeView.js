import { APP_CONSTANTS, CATEGORY_ALL } from '../constants.js';
import { formatCurrency, formatDate } from '../formatters.js';
import {
  getItemEffectiveTotal,
  getItemPurchasedQuantity,
  isItemPurchased,
} from '../models.js';
import { store } from '../store.js';
import { bindAppShellEvents, renderAppShell } from './components.js';
import { categoryIconSvg, escapeHtml, iconSvg } from './icons.js';
import {
  openCopyFromTemplateDialog,
  openCurrencySettingsDialog,
  openGroupDetailsModal,
  openGroupDialog,
  openGroupSelectorSheet,
  openPurchaseFormModal,
  openSubGroupDialog,
  showConfirmDialog,
  showToast,
} from './modals.js';

// Preserve horizontal scroll across home re-renders
let savedSubGroupScroll = 0;
let savedCatScroll = 0;
let shouldFocusSearch = false;
let activeHomeDocClick = null;

export function renderHomeView(container, { navigate }) {
  let overflowMenuOpen = false;
  let sortMenuOpen = false;

  const activeGroup = store.getActiveGroup();
  const subGroups = activeGroup ? store.getSubGroupsForGroup(activeGroup.id) : [];
  const activeSub = store.getActiveSubGroup();
  const allGroupItems = activeGroup ? store.getGroupItems(activeGroup.id) : [];
  const metrics = store.computeFinancialMetrics();
  const showSubGroupCardsView = subGroups.length > 0 && !activeSub;

  const summaryTitle = activeSub
    ? `${activeGroup?.name || 'PURCHASES'} • ${activeSub.name}`
    : activeGroup?.name || 'PURCHASE TRACKER';

  const groupTargetBudget = activeSub ? activeSub.targetBudget : activeGroup?.targetBudget;
  const hasValidGroupBudget = groupTargetBudget != null && groupTargetBudget > 0;
  const effectiveCardBudget = hasValidGroupBudget ? groupTargetBudget : metrics.itemsPlannedTotal;
  const budgetForProgress =
    effectiveCardBudget > 0 ? effectiveCardBudget : metrics.itemsPlannedTotal;
  const progress =
    budgetForProgress <= 0
      ? 0
      : Math.min(1, Math.max(0, metrics.totalActualSpent / budgetForProgress));
  const isOverBudgetPlanned =
    hasValidGroupBudget && metrics.itemsPlannedTotal > groupTargetBudget;

  function renderSubGroupCard(sg) {
    // Use the exact same calculation as opening the sub-group so tile and summary match 1:1
    const sgMetrics = store.computeFinancialMetrics({
      groupId: activeGroup?.id,
      subGroupId: sg.id,
    });
    const hasValidSubBudget = sg.targetBudget != null && sg.targetBudget > 0;
    const spent = sgMetrics.totalActualSpent;
    const remaining = sgMetrics.remainingBudget;
    const saved = sgMetrics.totalSaved;
    const boughtCount = sgMetrics.purchasedCount;
    const totalCount = sgMetrics.totalCount;

    return `
      <div class="card subgroup-card" data-sg-id="${escapeHtml(sg.id)}">
        <div class="subgroup-top">
          <div class="subgroup-left">
            <div class="avatar sm">${iconSvg('folder_special', 16)}</div>
            <div style="flex:1; min-width:0;">
              <div class="subgroup-name-row">
                ${sg.isPinned ? `<span style="color:var(--md-pin); display:inline-flex;">${iconSvg('push_pin', 14)}</span>` : ''}
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(sg.name)}</span>
              </div>
              ${hasValidSubBudget ? `
                <div class="muted" style="font-size:10.5px; margin-top:2px;">Sub Budget</div>
                <div class="tabular-nums" style="font-size:12px; font-weight:700; color:var(--md-primary);">${escapeHtml(formatCurrency(sg.targetBudget))}</div>
              ` : `
                <div class="muted" style="font-size:10.5px; margin-top:2px;">Items Planned</div>
                <div class="tabular-nums" style="font-size:12px; font-weight:700; color:var(--md-primary);">${escapeHtml(formatCurrency(sgMetrics.itemsPlannedTotal))}</div>
              `}
            </div>
          </div>

          <div class="subgroup-actions-col" data-stop="true">
            <div class="subgroup-action-btns">
              <button type="button" class="icon-btn xs sg-pin-btn" data-sg-id="${escapeHtml(sg.id)}" title="${sg.isPinned ? 'Unpin Sub-Group' : 'Pin Sub-Group to Top'}" style="color:${sg.isPinned ? 'var(--md-pin)' : 'inherit'};">
                ${iconSvg(sg.isPinned ? 'push_pin' : 'push_pin_outlined', 17)}
              </button>
              <button type="button" class="icon-btn xs sg-edit-btn" data-sg-id="${escapeHtml(sg.id)}" title="Edit Sub-Group">
                ${iconSvg('edit_outlined', 17)}
              </button>
              <button type="button" class="icon-btn xs sg-delete-btn" data-sg-id="${escapeHtml(sg.id)}" title="Delete Sub-Group" style="color:var(--md-error);">
                ${iconSvg('delete_outline', 17)}
              </button>
            </div>
            <span class="bought-pill tabular-nums">${boughtCount} of ${totalCount} bought</span>
          </div>
        </div>

        <div class="card-divider"></div>

        <div class="subgroup-metrics">
          <div>
            <div class="subgroup-metric-label">Spent</div>
            <div class="subgroup-metric-val tabular-nums" style="color:var(--md-green);">${escapeHtml(formatCurrency(spent))}</div>
          </div>
          <div style="text-align:center;">
            <div class="subgroup-metric-label">Remaining</div>
            <div class="subgroup-metric-val tabular-nums">${escapeHtml(formatCurrency(remaining))}</div>
          </div>
          <div style="text-align:right;">
            <div class="subgroup-metric-label">Saved</div>
            <div class="subgroup-metric-val tabular-nums" style="color:${saved >= 0 ? 'var(--md-green)' : 'var(--md-orange-text)'};">${escapeHtml(formatCurrency(saved))}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderItemTile(item) {
    const purchased = isItemPurchased(item);
    const purchasedQty = getItemPurchasedQuantity(item);
    const effectiveTotal = getItemEffectiveTotal(item);
    const unitPct = item.quantity > 1 ? Math.min(100, (purchasedQty / item.quantity) * 100) : 0;

    let dateSummary = '';
    if (item.purchaseDates.length > 0) {
      dateSummary =
        item.quantity === 1
          ? formatDate(item.purchaseDates[0])
          : `bought ${purchasedQty} out of ${item.quantity}`;
    }

    const statusClass = purchased
      ? 'purchased'
      : purchasedQty > 0
      ? 'partial'
      : 'pending';
    const statusLabel = purchased
      ? 'Purchased'
      : purchasedQty > 0
      ? `bought ${purchasedQty} out of ${item.quantity}`
      : 'Pending';

    return `
      <div class="card item-tile" data-item-id="${escapeHtml(item.id)}">
        <div class="item-checkbox-wrap" data-stop="true">
          <input
            type="checkbox"
            class="item-checkbox item-toggle-chk"
            data-item-id="${escapeHtml(item.id)}"
            ${purchased ? 'checked' : ''}
            aria-label="Mark ${escapeHtml(item.name)} as purchased"
          />
        </div>

        <div class="item-details">
          <div class="item-name ${purchased ? 'purchased' : ''}">${escapeHtml(item.name)}</div>
          <div class="item-meta-row">
            <span class="category-badge">
              ${categoryIconSvg(item.category, store.customIcons, 12)}
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.category)}</span>
            </span>
            <span class="item-qty-price tabular-nums">
              ${item.quantity > 1
                ? `${item.quantity} &times; ${escapeHtml(formatCurrency(item.plannedPrice))}`
                : escapeHtml(formatCurrency(item.plannedPrice))}
            </span>
          </div>
          ${item.quantity > 1 ? `
            <div class="item-unit-bar" aria-hidden="true">
              <div class="item-unit-bar-fill" style="width:${unitPct.toFixed(1)}%;"></div>
            </div>
          ` : ''}
          ${item.notes ? `<div class="item-notes">${escapeHtml(item.notes)}</div>` : ''}
        </div>

        ${item.quantity > 1 && !purchased ? `
          <button
            type="button"
            class="quick-add-btn item-quick-add"
            data-item-id="${escapeHtml(item.id)}"
            title="Record 1 Bought Today"
            aria-label="Record 1 unit of ${escapeHtml(item.name)} bought today"
          >
            ${iconSvg('add_circle', 22)}
          </button>
        ` : ''}

        <div class="item-right">
          <div class="item-total tabular-nums ${purchased ? 'purchased' : ''}">${escapeHtml(formatCurrency(effectiveTotal))}</div>
          <span class="status-badge ${statusClass}">${escapeHtml(statusLabel)}</span>
          ${dateSummary ? `<div class="item-date-sub">${escapeHtml(dateSummary)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function getVisibleSubGroups(displayedItems) {
    const q = store.searchQuery.trim().toLowerCase();
    const catStatusActive =
      store.selectedCategory !== CATEGORY_ALL || store.statusFilter !== 'all';

    if (!q && !catStatusActive) {
      return subGroups;
    }

    const matchingItemSubIds = new Set(
      displayedItems.map((i) => i.subGroupId).filter(Boolean)
    );

    return subGroups.filter((sg) => {
      if (matchingItemSubIds.has(sg.id)) return true;
      if (!q) return false;
      const nameMatches = sg.name.toLowerCase().includes(q);
      if (!nameMatches) return false;
      if (!catStatusActive) return true;

      return allGroupItems.some((item) => {
        if (item.subGroupId !== sg.id) return false;
        if (store.selectedCategory !== CATEGORY_ALL && item.category !== store.selectedCategory) {
          return false;
        }
        const itemBought = getItemPurchasedQuantity(item) > 0 || Boolean(item.isCompleted);
        if (store.statusFilter === 'purchased' && !itemBought) return false;
        if (store.statusFilter === 'pending' && itemBought) return false;
        return true;
      });
    });
  }

  function renderListRegion(displayedItems) {
    const unassignedItems = displayedItems.filter((i) => !i.subGroupId);
    const hasActiveFilters =
      Boolean(store.searchQuery.trim()) ||
      store.selectedCategory !== CATEGORY_ALL ||
      store.statusFilter !== 'all';

    if (showSubGroupCardsView) {
      const visibleSubGroups = getVisibleSubGroups(displayedItems);
      if (visibleSubGroups.length === 0 && unassignedItems.length === 0) {
        return `
          <div class="empty-state">
            ${iconSvg('folder_special', 52)}
            <div style="font-size:16px; font-weight:700; color:var(--md-on-surface);">No matching sub-groups found</div>
            <div style="font-size:13px;">
              No sub-group names or purchases match your current search or filter criteria.
            </div>
            ${hasActiveFilters ? `
              <button type="button" id="empty-clear-filters-btn" class="btn btn-tonal btn-sm" style="margin-top:4px;">
                Clear Filters
              </button>
            ` : ''}
          </div>
        `;
      }
      return `
        ${visibleSubGroups.length > 0 ? `
          <div class="responsive-grid-2">
            ${visibleSubGroups.map((sg) => renderSubGroupCard(sg)).join('')}
          </div>
        ` : ''}
        ${unassignedItems.length > 0 ? `
          <div class="section-header" style="margin-top:10px;">
            <h3 style="margin:0; font-size:14px; font-weight:700;">Main Unassigned Purchases (${unassignedItems.length})</h3>
          </div>
          <div class="list-stack">
            ${unassignedItems.map(renderItemTile).join('')}
          </div>
        ` : ''}
      `;
    }

    if (displayedItems.length === 0) {
      return `
        <div class="empty-state">
          ${iconSvg('shopping_bag_outlined', 52)}
          <div style="font-size:16px; font-weight:700; color:var(--md-on-surface);">No purchases found</div>
          <div style="font-size:13px;">
            ${hasActiveFilters
              ? 'No items match your current search or filter criteria.'
              : 'Tap "+ Add Purchase" to add your first item.'}
          </div>
          ${hasActiveFilters ? `
            <button type="button" id="empty-clear-filters-btn" class="btn btn-tonal btn-sm" style="margin-top:4px;">
              Clear Filters
            </button>
          ` : ''}
        </div>
      `;
    }

    return `
      <div class="list-stack">
        ${displayedItems.map(renderItemTile).join('')}
      </div>
    `;
  }

  function bindDynamicListEvents() {
    container.querySelector('#empty-clear-filters-btn')?.addEventListener('click', () => {
      store.searchQuery = '';
      store.selectedCategory = CATEGORY_ALL;
      store.statusFilter = 'all';
      store.isSearching = false;
      store.notify();
    });

    container.querySelectorAll('.subgroup-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-stop="true"]')) return;
        store.selectSubGroup(card.dataset.sgId);
      });
    });

    container.querySelectorAll('.sg-pin-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sg = store.togglePinSubGroup(btn.dataset.sgId);
        if (sg) showToast(sg.isPinned ? `Pinned "${sg.name}" to top!` : `Unpinned "${sg.name}"`);
      });
    });

    container.querySelectorAll('.sg-edit-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sg = store.subGroups.find((s) => s.id === btn.dataset.sgId);
        if (sg) openSubGroupDialog({ existingSubGroup: sg });
      });
    });

    container.querySelectorAll('.sg-delete-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const sg = store.subGroups.find((s) => s.id === btn.dataset.sgId);
        if (!sg) return;
        const sgItems = store.items.filter((i) => i.subGroupId === sg.id);
        const ok = await showConfirmDialog({
          title: `Delete Sub-Group "${sg.name}"?`,
          message:
            sgItems.length === 0
              ? 'Are you sure you want to delete this sub-group?'
              : `Are you sure you want to delete "${sg.name}" and all ${sgItems.length} purchase items inside it?`,
          confirmLabel: 'Delete All',
          danger: true,
        });
        if (ok) {
          store.deleteSubGroup(sg.id);
          showToast(`Deleted Sub-Group "${sg.name}" and its items.`);
        }
      });
    });

    container.querySelectorAll('.item-toggle-chk').forEach((chk) => {
      chk.addEventListener('click', (e) => e.stopPropagation());
      chk.addEventListener('change', () => {
        store.toggleItemPurchased(chk.dataset.itemId);
      });
    });

    container.querySelectorAll('.item-quick-add').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const updated = store.addUnitBoughtToday(btn.dataset.itemId);
        if (updated) {
          showToast(`Recorded 1 unit of "${updated.name}" bought today!`, { duration: 2000 });
        }
      });
    });

    container.querySelectorAll('.item-tile').forEach((tile) => {
      tile.addEventListener('click', (e) => {
        if (e.target.closest('[data-stop="true"]') || e.target.closest('.item-quick-add')) return;
        const item = store.items.find((i) => i.id === tile.dataset.itemId);
        if (item) openPurchaseFormModal({ existingItem: item });
      });
    });
  }

  function paint() {
    const displayedItems = store.getFilteredAndSortedItems();
    const themeLabel =
      store.themeMode === 'dark'
        ? 'Theme: Dark'
        : store.themeMode === 'light'
        ? 'Theme: Light'
        : 'Theme: Auto';

    const headerActionsHtml = `
      <button type="button" id="home-search-btn" class="icon-btn" title="Search Purchases" aria-label="Search Purchases">
        ${iconSvg(store.isSearching ? 'close' : 'search', 20)}
      </button>
      <button type="button" id="home-help-btn" class="icon-btn hide-mobile" title="User Guide &amp; Help" aria-label="User Guide">
        ${iconSvg('help_outline', 20)}
      </button>
      <button type="button" id="home-group-btn" class="icon-btn" title="Switch Group" aria-label="Switch Group">
        ${iconSvg('folder_copy', 20)}
      </button>

      <div class="menu-wrapper">
        <button type="button" id="home-overflow-btn" class="icon-btn" title="More Options" aria-label="More Options">
          ${iconSvg('more_vert', 20)}
        </button>
        <div id="home-overflow-menu" class="dropdown-menu" style="display:${overflowMenuOpen ? 'block' : 'none'};">
          <button type="button" class="dropdown-item" data-menu="user_guide">
            ${iconSvg('menu_book', 18)} <span>User Guide &amp; Help</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="currency_settings">
            ${iconSvg('currency_exchange', 18)} <span>Currency Settings</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="copy_template">
            ${iconSvg('copy_outlined', 18)} <span>Copy Items from Template</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="manage_templates">
            ${iconSvg('edit_note', 18)} <span>Manage Master Templates</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="calendar">
            ${iconSvg('calendar_month', 18)} <span>Monthly Calendar View</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="switch_group">
            ${iconSvg('folder_outlined', 18)} <span>Switch Group</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="manage_categories">
            ${iconSvg('category_outlined', 18)} <span>Manage Categories</span>
          </button>
          <button type="button" class="dropdown-item" data-menu="backup_restore">
            ${iconSvg('import_export', 18)} <span>Backup &amp; Restore Data</span>
          </button>
          <div class="dropdown-divider"></div>
          <button type="button" class="dropdown-item" data-menu="toggle_theme">
            ${iconSvg('dark_mode', 18)} <span>${themeLabel}</span>
          </button>
          <button type="button" class="dropdown-item danger" data-menu="logout">
            ${iconSvg('logout', 18)} <span>Logout (@${escapeHtml(store.auth?.owner || '')})</span>
          </button>
        </div>
      </div>
    `;

    const bodyHtml = `
      <!-- Active Group Context Strip -->
      <div class="group-context-bar">
        <button type="button" id="home-group-pill" class="group-switcher-pill" title="Switch or manage groups">
          <span class="group-switcher-icon">${iconSvg('folder_outlined', 14)}</span>
          <span class="group-switcher-name">${escapeHtml(activeGroup?.name || 'Main Purchase Group')}</span>
          <span class="muted" style="display:inline-flex;">${iconSvg('chevron_right', 16)}</span>
        </button>

        ${subGroups.length === 0 ? `
          <button type="button" id="sub-add-text-btn" class="btn btn-text btn-sm">
            ${iconSvg('add_circle_outline', 17)} Add Sub-Group / Month
          </button>
        ` : ''}
      </div>

      <!-- Sub-Groups / Months Horizontal Choice Bar -->
      ${subGroups.length > 0 ? `
        <div class="subgroups-bar">
          <div class="chips-scroll" id="home-sg-scroll">
            <button type="button" class="chip sg-chip ${!activeSub ? 'selected' : ''}" data-sg="">
              All Months/Groups
            </button>
            ${subGroups.map((sg) => `
              <button type="button" class="chip sg-chip ${activeSub?.id === sg.id ? 'selected' : ''}" data-sg="${escapeHtml(sg.id)}">
                ${sg.isPinned ? `<span style="color:var(--md-pin); display:inline-flex;">${iconSvg('push_pin', 14)}</span>` : ''}
                <span>${escapeHtml(sg.name)}</span>
              </button>
            `).join('')}
          </div>
          <button type="button" id="sub-copy-tmpl-btn" class="icon-btn tonal" title="Copy Template into Sub-Group">
            ${iconSvg('copy_outlined', 18)}
          </button>
          <button type="button" id="sub-add-btn" class="icon-btn filled" title="Add Sub-Group / Month">
            ${iconSvg('add', 20)}
          </button>
        </div>
      ` : ''}

      <!-- Summary Hero Card -->
      <div class="summary-wrapper">
        <section class="summary-card">
          <div class="summary-header">
            <button type="button" id="summary-title-btn" class="summary-title-btn" title="View Group Financial Summary">
              <span class="summary-title-text">${escapeHtml(summaryTitle)}</span>
              ${iconSvg('info_outline', 14)}
            </button>
            <span class="summary-badge tabular-nums">${metrics.purchasedCount} of ${metrics.totalCount} bought</span>
          </div>

          <div class="summary-budget-row">
            <div style="min-width:0; flex:1;">
              <div class="summary-budget-label">
                ${hasValidGroupBudget ? 'Total Group Budget' : 'Items Planned Total'}
              </div>
              <div class="summary-budget-value-row">
                <span class="summary-budget-value tabular-nums">${escapeHtml(formatCurrency(effectiveCardBudget))}</span>
                <button type="button" id="summary-edit-budget-btn" class="summary-edit-btn" title="Edit Budget" aria-label="Edit Budget">
                  ${iconSvg('edit_outlined', 17)}
                </button>
              </div>
            </div>

            ${hasValidGroupBudget ? `
              <div class="summary-planned-col">
                <div class="summary-planned-label ${isOverBudgetPlanned ? 'warn' : ''}">
                  ${isOverBudgetPlanned ? iconSvg('warning_amber', 14) : ''}
                  <span>Items Planned</span>
                </div>
                <div class="summary-planned-value tabular-nums ${isOverBudgetPlanned ? 'warn' : ''}">
                  ${escapeHtml(formatCurrency(metrics.itemsPlannedTotal))}
                </div>
              </div>
            ` : ''}
          </div>

          <div class="summary-divider"></div>

          <div class="summary-metrics-row">
            <div class="summary-metric-col">
              <div class="summary-metric-label">
                ${iconSvg('check_circle_outline', 14)} <span>Spent</span>
              </div>
              <div class="summary-metric-value tabular-nums">${escapeHtml(formatCurrency(metrics.totalActualSpent))}</div>
            </div>
            <div class="summary-v-divider"></div>
            <div class="summary-metric-col center">
              <div class="summary-metric-label">
                ${iconSvg('pending_actions', 14)} <span>Remaining</span>
              </div>
              <div class="summary-metric-value tabular-nums">${escapeHtml(formatCurrency(metrics.remainingBudget))}</div>
            </div>
            <div class="summary-v-divider"></div>
            <div class="summary-metric-col right">
              <div class="summary-metric-label">
                ${iconSvg('savings_outlined', 14)} <span>Saved</span>
              </div>
              <div class="summary-metric-value tabular-nums ${metrics.totalSaved >= 0 ? 'saved-pos' : 'saved-neg'}">
                ${escapeHtml(formatCurrency(metrics.totalSaved))}
              </div>
            </div>
          </div>

          <div class="summary-progress-row">
            <div class="summary-progress-track">
              <div class="summary-progress-fill" style="width:${(progress * 100).toFixed(1)}%;"></div>
            </div>
            <span class="summary-progress-pct tabular-nums">${Math.round(progress * 100)}%</span>
          </div>
        </section>
      </div>

      <!-- Expandable Inline Search Bar -->
      ${store.isSearching ? `
        <div class="inline-search-bar">
          <div class="search-input-box">
            <span class="muted" style="display:inline-flex;">${iconSvg('search', 18)}</span>
            <input
              id="home-search-input"
              type="text"
              placeholder="Search items, categories, or notes..."
              value="${escapeHtml(store.searchQuery)}"
            />
            ${store.searchQuery ? `
              <button type="button" id="home-search-clear-btn" class="icon-btn xs" aria-label="Clear search">
                ${iconSvg('close', 16)}
              </button>
            ` : ''}
          </div>
        </div>
      ` : ''}

      <!-- Category Filter Chips -->
      <div class="category-chips-scroll" id="home-cat-scroll">
        <button type="button" class="chip filter cat-chip ${store.selectedCategory === CATEGORY_ALL ? 'selected' : ''}" data-cat="${CATEGORY_ALL}">
          ${CATEGORY_ALL}
        </button>
        ${store.categories.map((cat) => `
          <button type="button" class="chip filter cat-chip ${store.selectedCategory === cat ? 'selected' : ''}" data-cat="${escapeHtml(cat)}">
            ${categoryIconSvg(cat, store.customIcons, 15)}
            <span>${escapeHtml(cat)}</span>
          </button>
        `).join('')}
      </div>

      <!-- Status & Sort Bar -->
      <div class="status-sort-bar">
        <div class="segmented-control" role="group" aria-label="Status Filter">
          <button type="button" class="segment-btn status-seg ${store.statusFilter === 'all' ? 'selected' : ''}" data-status="all">All</button>
          <button type="button" class="segment-btn status-seg ${store.statusFilter === 'pending' ? 'selected' : ''}" data-status="pending">Pending</button>
          <button type="button" class="segment-btn status-seg ${store.statusFilter === 'purchased' ? 'selected' : ''}" data-status="purchased">Bought</button>
        </div>

        <button
          type="button"
          id="sort-dir-btn"
          class="icon-btn sm outlined"
          style="color:var(--md-primary);"
          title="${store.isSortAscending ? 'Ascending Order (Tap to Flip)' : 'Descending Order (Tap to Flip)'}"
        >
          ${iconSvg(store.isSortAscending ? 'arrow_upward' : 'arrow_downward', 17)}
        </button>

        <div class="menu-wrapper">
          <button type="button" id="sort-menu-btn" class="icon-btn sm outlined" title="Sort Items">
            ${iconSvg('sort', 18)}
          </button>
          <div id="sort-dropdown" class="dropdown-menu" style="min-width:205px; display:${sortMenuOpen ? 'block' : 'none'};">
            ${[
              { id: 'name', label: store.sortOption === 'name' ? (store.isSortAscending ? 'Name (A → Z)' : 'Name (Z → A)') : 'Sort by Name' },
              { id: 'price', label: store.sortOption === 'price' ? (store.isSortAscending ? 'Price (Low → High)' : 'Price (High → Low)') : 'Sort by Price' },
              { id: 'date', label: store.sortOption === 'date' ? (store.isSortAscending ? 'Date (Oldest → Newest)' : 'Date (Newest → Oldest)') : 'Sort by Date' },
              { id: 'status', label: 'Sort by Status' },
            ].map((opt) => `
              <button type="button" class="dropdown-item sort-opt-btn" data-sort="${opt.id}" style="justify-content:space-between;">
                <span>${escapeHtml(opt.label)}</span>
                ${store.sortOption === opt.id ? `<span style="color:var(--md-primary); display:inline-flex;">${iconSvg(store.isSortAscending ? 'arrow_upward' : 'arrow_downward', 16)}</span>` : ''}
              </button>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- Section Header -->
      <div class="section-header" id="home-section-header">
        <h2 class="section-title">
          ${showSubGroupCardsView
            ? `Sub-Groups / Months (${getVisibleSubGroups(displayedItems).length})`
            : `Your Purchases (${displayedItems.length})`}
        </h2>
        <span class="section-hint">
          ${showSubGroupCardsView ? 'Tap to open sub-group' : 'Tap item to edit'}
        </span>
      </div>

      <!-- Dynamic List Content -->
      <div id="home-dynamic-content">
        ${renderListRegion(displayedItems)}
      </div>
    `;

    const fabHtml = `
      <button
        type="button"
        id="home-fab"
        class="fab fab-icon"
        title="Add Purchase"
        aria-label="Add Purchase"
        data-tooltip="Add Purchase"
      >
        ${iconSvg('add', 26)}
      </button>
    `;

    container.innerHTML = renderAppShell({
      activeRoute: 'home',
      title: APP_CONSTANTS.appName,
      headerActionsHtml,
      bodyHtml,
      fabHtml,
    });

    bindAppShellEvents(container, { navigate });

    // Restore horizontal chip scroll positions
    const sgScrollEl = container.querySelector('#home-sg-scroll');
    if (sgScrollEl) {
      sgScrollEl.scrollLeft = savedSubGroupScroll;
      sgScrollEl.addEventListener('scroll', () => {
        savedSubGroupScroll = sgScrollEl.scrollLeft;
      });
    }
    const catScrollEl = container.querySelector('#home-cat-scroll');
    if (catScrollEl) {
      catScrollEl.scrollLeft = savedCatScroll;
      catScrollEl.addEventListener('scroll', () => {
        savedCatScroll = catScrollEl.scrollLeft;
      });
    }

    // Search input: update list in-place so focus never flickers!
    const searchInp = container.querySelector('#home-search-input');
    if (searchInp) {
      if (shouldFocusSearch) {
        shouldFocusSearch = false;
        searchInp.focus();
        searchInp.setSelectionRange(searchInp.value.length, searchInp.value.length);
      }
      searchInp.addEventListener('input', (e) => {
        store.searchQuery = e.target.value;
        const filtered = store.getFilteredAndSortedItems();
        const listRoot = container.querySelector('#home-dynamic-content');
        const hdrTitle = container.querySelector('#home-section-header .section-title');
        if (listRoot) {
          listRoot.innerHTML = renderListRegion(filtered);
          bindDynamicListEvents();
        }
        if (hdrTitle) {
          hdrTitle.textContent = showSubGroupCardsView
            ? `Sub-Groups / Months (${getVisibleSubGroups(filtered).length})`
            : `Your Purchases (${filtered.length})`;
        }
      });
    }

    container.querySelector('#home-search-clear-btn')?.addEventListener('click', () => {
      store.searchQuery = '';
      shouldFocusSearch = true;
      paint();
    });

    container.querySelector('#home-search-btn')?.addEventListener('click', () => {
      if (store.isSearching) {
        store.isSearching = false;
        store.searchQuery = '';
        shouldFocusSearch = false;
      } else {
        store.isSearching = true;
        shouldFocusSearch = true;
      }
      store.notify();
    });

    container.querySelector('#home-help-btn')?.addEventListener('click', () => navigate('guide'));
    container.querySelector('#home-calendar-btn')?.addEventListener('click', () => navigate('calendar'));
    container.querySelector('#home-group-btn')?.addEventListener('click', openGroupSelectorSheet);
    container.querySelector('#home-group-pill')?.addEventListener('click', openGroupSelectorSheet);

    container.querySelector('#home-overflow-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      overflowMenuOpen = !overflowMenuOpen;
      sortMenuOpen = false;
      container.querySelector('#home-overflow-menu').style.display = overflowMenuOpen ? 'block' : 'none';
      container.querySelector('#sort-dropdown').style.display = 'none';
    });

    container.querySelector('#sort-menu-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      sortMenuOpen = !sortMenuOpen;
      overflowMenuOpen = false;
      container.querySelector('#sort-dropdown').style.display = sortMenuOpen ? 'block' : 'none';
      container.querySelector('#home-overflow-menu').style.display = 'none';
    });

    container.querySelectorAll('[data-menu]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        overflowMenuOpen = false;
        const action = btn.dataset.menu;
        if (action === 'user_guide') navigate('guide');
        else if (action === 'currency_settings') openCurrencySettingsDialog();
        else if (action === 'copy_template') {
          openCopyFromTemplateDialog({
            preSelectedSubGroupId: activeSub?.id ?? null,
            onManageTemplates: () => navigate('templates'),
          });
        } else if (action === 'manage_templates') navigate('templates');
        else if (action === 'calendar') navigate('calendar');
        else if (action === 'switch_group') openGroupSelectorSheet();
        else if (action === 'manage_categories') navigate('categories');
        else if (action === 'backup_restore') navigate('backup');
        else if (action === 'toggle_theme') {
          const next =
            store.themeMode === 'system'
              ? 'light'
              : store.themeMode === 'light'
              ? 'dark'
              : 'system';
          store.setThemeMode(next);
        } else if (action === 'logout') {
          const hasUnsynced = store.hasPendingWrite;
          const ok = await showConfirmDialog({
            title: hasUnsynced ? 'Unsynchronized Changes!' : 'Logout from GitHub?',
            message: hasUnsynced
              ? 'Warning: You have unsynchronized local changes that have not been pushed to GitHub yet.\n\nLogging out will clear your saved GitHub credentials and permanently discard those unsynced changes.'
              : 'This will clear your saved GitHub credentials and local cache from this browser.',
            confirmLabel: hasUnsynced ? 'Discard & Logout' : 'Logout',
            danger: true,
          });
          if (ok) {
            store.logout({ confirmed: true });
          }
        }
      });
    });

    container.querySelectorAll('.sg-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.selectSubGroup(btn.dataset.sg || null);
      });
    });

    container.querySelector('#sub-copy-tmpl-btn')?.addEventListener('click', () => {
      openCopyFromTemplateDialog({
        preSelectedSubGroupId: activeSub?.id ?? null,
        onManageTemplates: () => navigate('templates'),
      });
    });

    container.querySelector('#sub-add-btn')?.addEventListener('click', () => openSubGroupDialog());
    container.querySelector('#sub-add-text-btn')?.addEventListener('click', () => openSubGroupDialog());

    container.querySelector('#summary-title-btn')?.addEventListener('click', openGroupDetailsModal);
    container.querySelector('#summary-edit-budget-btn')?.addEventListener('click', () => {
      if (activeSub) openSubGroupDialog({ existingSubGroup: activeSub });
      else if (activeGroup) openGroupDialog({ existingGroup: activeGroup });
    });

    container.querySelectorAll('.cat-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.selectedCategory = btn.dataset.cat;
        store.notify();
      });
    });

    container.querySelectorAll('.status-seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.statusFilter = btn.dataset.status;
        store.notify();
      });
    });

    container.querySelector('#sort-dir-btn')?.addEventListener('click', () => {
      store.isSortAscending = !store.isSortAscending;
      store.notify();
    });

    container.querySelectorAll('.sort-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opt = btn.dataset.sort;
        if (store.sortOption === opt) {
          store.isSortAscending = !store.isSortAscending;
        } else {
          store.sortOption = opt;
          store.isSortAscending = opt === 'price' || opt === 'date' ? false : true;
        }
        sortMenuOpen = false;
        store.notify();
      });
    });

    bindDynamicListEvents();

    container.querySelector('#home-fab')?.addEventListener('click', () => {
      openPurchaseFormModal();
    });

    if (activeHomeDocClick) {
      document.removeEventListener('click', activeHomeDocClick);
      activeHomeDocClick = null;
    }

    activeHomeDocClick = () => {
      const om = container.querySelector('#home-overflow-menu');
      const sm = container.querySelector('#sort-dropdown');
      if (!om && !sm) {
        document.removeEventListener('click', activeHomeDocClick);
        activeHomeDocClick = null;
        return;
      }
      if (overflowMenuOpen || sortMenuOpen) {
        overflowMenuOpen = false;
        sortMenuOpen = false;
        if (om) om.style.display = 'none';
        if (sm) sm.style.display = 'none';
      }
    };
    document.addEventListener('click', activeHomeDocClick);
  }

  paint();
}
