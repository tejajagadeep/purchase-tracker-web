import { SUPPORTED_CURRENCIES } from '../constants.js';
import {
  formatCurrency,
  formatCurrencyWithDecimals,
  formatDate,
  formatPriceForInput,
  fromDateInputValue,
  getCurrencySymbol,
  toDateInputValue,
  toLocalIsoString,
} from '../formatters.js';
import {
  getItemActualTotal,
  getItemPlannedTotal,
  getItemPurchasedQuantity,
  parsePurchaseItem,
} from '../models.js';
import { store } from '../store.js';
import { escapeHtml, iconSvg } from './icons.js';

// ---------------------------------------------------------------------------
// TOAST / SNACKBAR MANAGER
// ---------------------------------------------------------------------------

export function showToast(message, { actionLabel = null, onAction = null, duration = 3500 } = {}) {
  let root = document.getElementById('toast-container');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-container';
    root.className = 'toast-container';
    document.body.appendChild(root);
  }

  // Replace any active snackbar just like Material ScaffoldMessenger
  root.innerHTML = '';

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    ${actionLabel ? `<button type="button" class="toast-action">${escapeHtml(actionLabel)}</button>` : ''}
  `;

  if (actionLabel && onAction) {
    toast.querySelector('.toast-action').addEventListener('click', () => {
      onAction();
      toast.remove();
    });
  }

  root.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, duration);
}

// ---------------------------------------------------------------------------
// MODAL HOST HELPERS
// ---------------------------------------------------------------------------

function openModal(html, { centered = false, sheetResponsive = true, onClose = null } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = `modal-backdrop ${centered ? 'center' : ''} ${sheetResponsive ? 'sheet-responsive' : ''}`;
  backdrop.innerHTML = html;

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    if (onClose) onClose();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') close();
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener('keydown', onKeyDown);
  document.body.appendChild(backdrop);

  return { backdrop, close };
}

export function showConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" role="dialog" aria-modal="true">
        <div class="dialog-header">${escapeHtml(title)}</div>
        <div class="dialog-content" style="white-space:pre-line;">${escapeHtml(message)}</div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-text" data-action="cancel">${escapeHtml(cancelLabel)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-filled'}" data-action="confirm">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
      `,
      {
        centered: true,
        sheetResponsive: false,
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        },
      }
    );

    backdrop.querySelector('[data-action="cancel"]').addEventListener('click', () => {
      if (!settled) {
        settled = true;
        close();
        resolve(false);
      }
    });
    backdrop.querySelector('[data-action="confirm"]').addEventListener('click', () => {
      if (!settled) {
        settled = true;
        close();
        resolve(true);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// ADD / EDIT PURCHASE ITEM BOTTOM SHEET
// ---------------------------------------------------------------------------

export function openPurchaseFormModal({ existingItem = null, onSaved = null } = {}) {
  const groups = store.getRegularGroups();
  const categories = store.categories;
  const currency = getCurrencySymbol();

  const state = {
    name: existingItem?.name || '',
    quantity: existingItem?.quantity || 1,
    plannedPrice: existingItem ? formatPriceForInput(existingItem.plannedPrice) : '',
    actualPrice:
      existingItem?.actualPrice != null
        ? existingItem.quantity > 1
          ? formatPriceForInput(getItemActualTotal(existingItem))
          : formatPriceForInput(existingItem.actualPrice)
        : '',
    notes: existingItem?.notes || '',
    category:
      existingItem && categories.includes(existingItem.category)
        ? existingItem.category
        : categories[0] || 'Other',
    groupId: existingItem?.groupId || store.getActiveGroup()?.id || 'bike_touring',
    subGroupId:
      existingItem !== null
        ? existingItem.subGroupId ?? null
        : store.getActiveSubGroup()?.id ?? null,
    unitDates: [],
    savedUnitDates: [],
    unitPrices: [],
    error: '',
  };

  for (let i = 0; i < state.quantity; i++) {
    const d =
      existingItem && i < existingItem.purchaseDates.length
        ? existingItem.purchaseDates[i]
        : null;
    state.unitDates.push(d);
    state.savedUnitDates.push(d);
    const p =
      existingItem &&
      i < existingItem.unitActualPrices.length &&
      existingItem.unitActualPrices[i] != null
        ? formatPriceForInput(existingItem.unitActualPrices[i])
        : '';
    state.unitPrices.push(p);
  }

  const { backdrop, close } = openModal(`<div class="bottom-sheet" role="dialog" aria-modal="true"></div>`);
  const sheet = backdrop.querySelector('.bottom-sheet');

  function updateActualFromUnits() {
    const qty = Math.max(1, parseInt(state.quantity, 10) || 1);
    const plannedP = parseFloat(state.plannedPrice) || 0;
    if (qty > 1) {
      let sum = 0;
      let bought = 0;
      for (let i = 0; i < qty; i++) {
        if (state.unitDates[i]) {
          bought++;
          const up = parseFloat(state.unitPrices[i]);
          sum += !Number.isNaN(up) ? up : plannedP;
        }
      }
      state.actualPrice = bought > 0 ? formatPriceForInput(sum) : '';
    }
  }

  function render() {
    const isEditing = Boolean(existingItem);
    const availableSubs = store.getSubGroupsForGroup(state.groupId);
    if (state.subGroupId && !availableSubs.some((sg) => sg.id === state.subGroupId)) {
      state.subGroupId = null;
    }

    const qtyNum = Math.max(1, parseInt(state.quantity, 10) || 1);
    const plannedNum = parseFloat(state.plannedPrice) || 0;
    const totalPlanned = qtyNum * plannedNum;
    const boughtCount = state.unitDates.slice(0, qtyNum).filter(Boolean).length;

    sheet.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-body">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <h2 style="margin:0; font-size:20px; font-weight:700;">
            ${isEditing ? 'Edit Purchase' : 'Add New Purchase'}
          </h2>
          <div style="display:flex; align-items:center; gap:4px;">
            ${isEditing ? `
              <button type="button" id="pf-delete-btn" class="icon-btn" style="color:var(--md-error);" title="Delete Purchase">
                ${iconSvg('delete_outline', 22)}
              </button>
            ` : ''}
            <button type="button" id="pf-close-btn" class="icon-btn" title="Close">
              ${iconSvg('close', 20)}
            </button>
          </div>
        </div>

        ${state.error ? `<div class="alert-box error">${escapeHtml(state.error)}</div>` : ''}

        <form id="purchase-form">
          ${groups.length > 0 ? `
            <div class="form-field">
              <label class="form-label">Group</label>
              <div class="input-wrap">
                <span class="input-prefix">${iconSvg('folder_outlined', 18)}</span>
                <select id="pf-group" class="input-el">
                  ${groups.map((g) => `<option value="${escapeHtml(g.id)}" ${g.id === state.groupId ? 'selected' : ''}>${escapeHtml(g.name)}</option>`).join('')}
                </select>
              </div>
            </div>
          ` : ''}

          ${availableSubs.length > 0 ? `
            <div class="form-field">
              <label class="form-label">Sub-Group / Month (Optional)</label>
              <div class="input-wrap">
                <span class="input-prefix">${iconSvg('folder_special', 18)}</span>
                <select id="pf-subgroup" class="input-el">
                  <option value="">Main Group (No Sub-Group)</option>
                  ${availableSubs.map((sg) => `<option value="${escapeHtml(sg.id)}" ${sg.id === state.subGroupId ? 'selected' : ''}>${escapeHtml(sg.name)}</option>`).join('')}
                </select>
              </div>
            </div>
          ` : ''}

          <div class="form-field">
            <label class="form-label">Item Name *</label>
            <div class="input-wrap">
              <span class="input-prefix">${iconSvg('shopping_bag_outlined', 18)}</span>
              <input id="pf-name" type="text" class="input-el" placeholder="e.g. Riding Jacket" value="${escapeHtml(state.name)}" required />
            </div>
          </div>

          <div class="form-row">
            <div class="form-field" style="flex:1;">
              <label class="form-label">Planned Qty *</label>
              <div class="input-wrap">
                <span class="input-prefix">${iconSvg('numbers', 18)}</span>
                <input id="pf-qty" type="number" min="1" max="999999" step="1" class="input-el" value="${qtyNum}" required />
              </div>
            </div>
            <div class="form-field" style="flex:2;">
              <label class="form-label" id="pf-planned-label">
                ${qtyNum > 1 && totalPlanned > 0
                  ? `Planned Price (${escapeHtml(currency)}) * (${escapeHtml(formatCurrency(totalPlanned))})`
                  : `Planned Price (${escapeHtml(currency)}) *`}
              </label>
              <div class="input-wrap">
                <span class="input-prefix currency">${escapeHtml(currency)}</span>
                <input id="pf-planned" type="number" min="0" step="0.01" class="input-el" placeholder="8000" value="${escapeHtml(state.plannedPrice)}" required />
              </div>
            </div>
          </div>

          <div class="form-field">
            <label class="form-label">${qtyNum > 1 ? `Actual Total (${escapeHtml(currency)}) (Auto-calculated from units)` : `Actual Price (${escapeHtml(currency)}) (Optional)`}</label>
            <div class="input-wrap" style="${qtyNum > 1 ? 'opacity:0.85;' : ''}">
              <span class="input-prefix currency">${escapeHtml(currency)}</span>
              <input id="pf-actual" type="number" min="0" step="0.01" class="input-el" placeholder="${qtyNum > 1 ? 'Auto-summed from checked units' : 'Leave empty if same as planned'}" value="${escapeHtml(state.actualPrice)}" ${qtyNum > 1 ? 'readonly' : ''} />
            </div>
          </div>

          <div class="form-field">
            <label class="form-label">Category</label>
            <div class="input-wrap">
              <span class="input-prefix">${iconSvg('category_outlined', 18)}</span>
              <select id="pf-category" class="input-el">
                ${categories.map((c) => `<option value="${escapeHtml(c)}" ${c === state.category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="form-field">
            <label class="form-label">Notes / Fitting Costs (Optional)</label>
            <div class="input-wrap">
              <span class="input-prefix">${iconSvg('note_alt', 18)}</span>
              <input id="pf-notes" type="text" class="input-el" placeholder="e.g. ${escapeHtml(currency)}6,000 + ${escapeHtml(currency)}250 fitting" value="${escapeHtml(state.notes)}" />
            </div>
          </div>

          ${qtyNum === 1 ? `
            <div class="switch-row">
              <div>
                <div style="font-weight:600; font-size:15px;">Mark as Purchased</div>
                <div class="muted" style="font-size:12px;">
                  ${state.unitDates[0] ? `Bought on ${escapeHtml(formatDate(state.unitDates[0]))}` : 'Item is pending'}
                </div>
              </div>
              <label class="switch">
                <input id="pf-single-bought" type="checkbox" ${state.unitDates[0] ? 'checked' : ''} />
                <span class="switch-slider"></span>
              </label>
            </div>
            ${state.unitDates[0] ? `
              <div class="form-field" style="margin-top:6px;">
                <label class="form-label">Purchase Date *</label>
                <div class="input-wrap">
                  <span class="input-prefix">${iconSvg('calendar_month', 18)}</span>
                  <input id="pf-single-date" type="date" class="input-el" value="${toDateInputValue(state.unitDates[0])}" required />
                </div>
              </div>
            ` : ''}
          ` : `
            <div class="unit-card">
              <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
                <strong style="font-size:14px;">Unit Purchases (${boughtCount} of ${qtyNum} Bought)</strong>
                <button type="button" id="pf-toggle-all-units" class="btn btn-text btn-sm">
                  ${boughtCount === qtyNum ? 'Clear All' : 'Mark All Bought'}
                </button>
              </div>
              <div style="max-height:240px; overflow-y:auto;">
                ${Array.from({ length: qtyNum }, (_, i) => {
                  const isBought = Boolean(state.unitDates[i]);
                  return `
                    <div class="unit-row">
                      <div class="unit-row-head">
                        <input type="checkbox" class="item-checkbox pf-unit-chk" data-idx="${i}" ${isBought ? 'checked' : ''} />
                        <span class="unit-row-label">Unit ${i + 1}:</span>
                      </div>
                      <div class="unit-row-inputs">
                        <div style="flex:3; min-width:0;">
                          ${isBought
                            ? `<input type="date" class="unit-input pf-unit-date" data-idx="${i}" value="${toDateInputValue(state.unitDates[i])}" />`
                            : `<span class="muted" style="font-style:italic; font-size:12px;">Pending</span>`
                          }
                        </div>
                        <div style="flex:2; min-width:74px;">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            class="unit-input tabular-nums pf-unit-price"
                            data-idx="${i}"
                            placeholder="${plannedNum > 0 ? plannedNum.toFixed(0) : '0'}"
                            value="${escapeHtml(state.unitPrices[i] || '')}"
                            ${isBought ? '' : 'disabled'}
                            title="Paid (${escapeHtml(currency)})"
                            style="opacity:${isBought ? 1 : 0.5};"
                          />
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `}

          <button type="submit" class="btn btn-filled btn-block" style="margin-top:12px; padding:13px;">
            ${iconSvg('save', 18)} ${isEditing ? 'Save Changes' : 'Add Purchase'}
          </button>
        </form>
      </div>
    `;

    // Listeners
    sheet.querySelector('#pf-close-btn')?.addEventListener('click', close);

    sheet.querySelector('#pf-delete-btn')?.addEventListener('click', async () => {
      const ok = await showConfirmDialog({
        title: `Delete "${existingItem.name}"?`,
        message: 'Are you sure you want to delete this purchase item? This action cannot be undone.',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (ok) {
        store.deleteItem(existingItem.id);
        close();
        if (onSaved) onSaved();
      }
    });

    sheet.querySelector('#pf-group')?.addEventListener('change', (e) => {
      state.groupId = e.target.value;
      state.subGroupId = null;
      render();
    });

    sheet.querySelector('#pf-subgroup')?.addEventListener('change', (e) => {
      state.subGroupId = e.target.value || null;
    });

    sheet.querySelector('#pf-name')?.addEventListener('input', (e) => {
      state.name = e.target.value;
    });

    sheet.querySelector('#pf-qty')?.addEventListener('change', (e) => {
      const parsed = parseInt(e.target.value, 10);
      if (Number.isNaN(parsed) || parsed < 1) {
        state.error = 'Quantity must be at least 1';
        render();
        return;
      }
      state.error = '';
      state.quantity = parsed;
      while (state.unitDates.length < parsed) {
        state.unitDates.push(null);
        state.savedUnitDates.push(null);
        state.unitPrices.push('');
      }
      updateActualFromUnits();
      render();
    });

    sheet.querySelector('#pf-planned')?.addEventListener('input', (e) => {
      state.plannedPrice = e.target.value;
      const qty = Math.max(1, parseInt(state.quantity, 10) || 1);
      const p = parseFloat(state.plannedPrice) || 0;
      const lbl = sheet.querySelector('#pf-planned-label');
      if (lbl) {
        lbl.textContent =
          qty > 1 && qty * p > 0
            ? `Planned Price (${currency}) * (${formatCurrency(qty * p)})`
            : `Planned Price (${currency}) *`;
      }
      if (qty > 1) {
        updateActualFromUnits();
        const actEl = sheet.querySelector('#pf-actual');
        if (actEl) actEl.value = state.actualPrice;
      }
    });

    sheet.querySelector('#pf-actual')?.addEventListener('input', (e) => {
      state.actualPrice = e.target.value;
    });

    sheet.querySelector('#pf-category')?.addEventListener('change', (e) => {
      state.category = e.target.value;
    });

    sheet.querySelector('#pf-notes')?.addEventListener('input', (e) => {
      state.notes = e.target.value;
    });

    sheet.querySelector('#pf-single-bought')?.addEventListener('change', (e) => {
      state.unitDates[0] = e.target.checked
        ? state.savedUnitDates[0] || toLocalIsoString()
        : null;
      render();
    });

    sheet.querySelector('#pf-single-date')?.addEventListener('change', (e) => {
      const d = fromDateInputValue(e.target.value);
      if (d) {
        const iso = toLocalIsoString(d);
        state.unitDates[0] = iso;
        state.savedUnitDates[0] = iso;
      }
    });

    sheet.querySelector('#pf-toggle-all-units')?.addEventListener('click', () => {
      const qty = Math.max(1, parseInt(state.quantity, 10) || 1);
      const allBought = state.unitDates.slice(0, qty).filter(Boolean).length === qty;
      const nowIso = toLocalIsoString();
      for (let i = 0; i < qty; i++) {
        state.unitDates[i] = allBought ? null : state.savedUnitDates[i] || nowIso;
      }
      updateActualFromUnits();
      render();
    });

    sheet.querySelectorAll('.pf-unit-chk').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.idx);
        state.unitDates[idx] = e.target.checked
          ? state.savedUnitDates[idx] || toLocalIsoString()
          : null;
        updateActualFromUnits();
        render();
      });
    });

    sheet.querySelectorAll('.pf-unit-date').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.idx);
        const d = fromDateInputValue(e.target.value);
        if (d) {
          const iso = toLocalIsoString(d);
          state.unitDates[idx] = iso;
          state.savedUnitDates[idx] = iso;
        }
      });
    });

    sheet.querySelectorAll('.pf-unit-price').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.idx);
        state.unitPrices[idx] = e.target.value;
        updateActualFromUnits();
        const actEl = sheet.querySelector('#pf-actual');
        if (actEl) actEl.value = state.actualPrice;
      });
    });

    sheet.querySelector('#purchase-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const cleanName = state.name.trim();
      if (!cleanName) {
        state.error = 'Please enter item name';
        render();
        return;
      }
      const qtyInputEl = sheet.querySelector('#pf-qty');
      const qty = parseInt(qtyInputEl ? qtyInputEl.value : state.quantity, 10);
      if (Number.isNaN(qty) || qty < 1) {
        state.error = 'Quantity must be at least 1';
        render();
        return;
      }
      const plannedPrice = parseFloat(state.plannedPrice);
      if (Number.isNaN(plannedPrice) || plannedPrice < 0) {
        state.error = 'Invalid planned price';
        render();
        return;
      }

      // Duplicate name check in target group & subGroup
      const lowerName = cleanName.toLowerCase();
      const targetSubId = state.subGroupId || null;
      const duplicate = store.items.some((i) => {
        if (existingItem && i.id === existingItem.id) return false;
        return (
          i.groupId === state.groupId &&
          (i.subGroupId ?? null) === targetSubId &&
          i.name.trim().toLowerCase() === lowerName
        );
      });

      if (duplicate) {
        let listName = 'this list';
        if (targetSubId) {
          const sg = store.subGroups.find((s) => s.id === targetSubId);
          if (sg) listName = `"${sg.name}"`;
        } else {
          const g = store.groups.find((gr) => gr.id === state.groupId);
          if (g) listName = `"${g.name}"`;
        }
        showToast(`An item named "${cleanName}" already exists in ${listName}.`);
        return;
      }

      const validDates = [];
      const unitActualPrices = [];
      let sumUnitPrices = 0;
      let boughtCountLocal = 0;

      for (let i = 0; i < qty; i++) {
        if (state.unitDates[i]) {
          boughtCountLocal++;
          validDates.push(state.unitDates[i]);
          const p = parseFloat(state.unitPrices[i]);
          if (!Number.isNaN(p) && p >= 0) {
            unitActualPrices.push(p);
            sumUnitPrices += p;
          } else {
            unitActualPrices.push(null);
            sumUnitPrices += plannedPrice;
          }
        }
      }

      const actualRaw = state.actualPrice.trim();
      const actualParsed = actualRaw !== '' ? parseFloat(actualRaw) : null;
      const finalActualPrice =
        qty > 1
          ? boughtCountLocal > 0
            ? sumUnitPrices / boughtCountLocal
            : null
          : !Number.isNaN(actualParsed)
          ? actualParsed
          : null;

      const isCompletedVal =
        qty === 1 ? Boolean(state.unitDates[0]) : validDates.length >= qty;

      const previousGroupId = store.getActiveGroup()?.id;
      const itemObj = parsePurchaseItem({
        id: existingItem?.id || Date.now().toString(),
        groupId: state.groupId,
        subGroupId: targetSubId,
        name: cleanName,
        quantity: qty,
        plannedPrice,
        actualPrice: finalActualPrice,
        unitActualPrices,
        category: state.category,
        purchaseDates: validDates,
        isCompleted: isCompletedVal,
        notes: state.notes.trim() || null,
      });

      store.upsertItem(itemObj, existingItem?.id || null);
      close();

      if (previousGroupId && state.groupId !== previousGroupId) {
        const targetGroup = store.groups.find((g) => g.id === state.groupId);
        showToast(`Moved "${itemObj.name}" to ${targetGroup?.name || 'selected group'}`);
      }
      if (onSaved) onSaved();
    });
  }

  render();
}

// ---------------------------------------------------------------------------
// GROUP & SUB-GROUP DIALOGS
// ---------------------------------------------------------------------------

export function openGroupDialog({ existingGroup = null } = {}) {
  const currency = getCurrencySymbol();
  const isEdit = Boolean(existingGroup);

  const { backdrop, close } = openModal(
    `
    <div class="dialog-box" role="dialog" aria-modal="true">
      <div class="dialog-header">${isEdit ? 'Edit Purchase Group' : 'Add Purchase Group'}</div>
      <form id="group-dialog-form">
        <div class="dialog-content">
          <div class="form-field">
            <label class="form-label">Group Name * (Max 30 chars)</label>
            <div class="input-wrap">
              <input id="gd-name" type="text" maxlength="30" class="input-el" placeholder="e.g. Car Touring, Monthly Expenses" value="${escapeHtml(existingGroup?.name || '')}" required />
            </div>
            <div id="gd-err" class="field-error"></div>
          </div>
          <div class="form-field">
            <label class="form-label">Group Description (Optional)</label>
            <div class="input-wrap">
              <span class="input-prefix">${iconSvg('description', 18)}</span>
              <input id="gd-desc" type="text" class="input-el" placeholder="e.g. Trip to Leh & Ladakh" value="${escapeHtml(existingGroup?.description || '')}" />
            </div>
          </div>
          <div class="form-field">
            <label class="form-label">Target Group Budget (${escapeHtml(currency)}) (Optional)</label>
            <div class="input-wrap">
              <span class="input-prefix currency">${escapeHtml(currency)}</span>
              <input id="gd-budget" type="number" min="0" step="0.01" class="input-el" placeholder="e.g. 250000" value="${existingGroup?.targetBudget != null ? escapeHtml(formatPriceForInput(existingGroup.targetBudget)) : ''}" />
            </div>
          </div>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-text" id="gd-cancel">Cancel</button>
          <button type="submit" class="btn btn-filled">${isEdit ? 'Save' : 'Create'}</button>
        </div>
      </form>
    </div>
    `,
    { centered: true, sheetResponsive: false }
  );

  backdrop.querySelector('#gd-name').focus();
  backdrop.querySelector('#gd-cancel').addEventListener('click', close);
  backdrop.querySelector('#group-dialog-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = backdrop.querySelector('#gd-name').value.trim();
    const errEl = backdrop.querySelector('#gd-err');
    if (!name) {
      if (errEl) errEl.textContent = 'Please enter group name';
      return;
    }
    const desc = backdrop.querySelector('#gd-desc').value.trim();
    const budgetRaw = backdrop.querySelector('#gd-budget').value.trim();
    const budget = budgetRaw !== '' ? parseFloat(budgetRaw) : null;

    if (isEdit) {
      store.updateGroup(existingGroup.id, {
        name,
        description: desc || null,
        targetBudget: !Number.isNaN(budget) ? budget : null,
      });
    } else {
      store.addGroup({
        name,
        description: desc || null,
        targetBudget: !Number.isNaN(budget) ? budget : null,
      });
    }
    close();
  });
}

export function openSubGroupDialog({ existingSubGroup = null } = {}) {
  const currency = getCurrencySymbol();
  const isEdit = Boolean(existingSubGroup);

  const { backdrop, close } = openModal(
    `
    <div class="dialog-box" role="dialog" aria-modal="true">
      <div class="dialog-header">${isEdit ? `Edit "${escapeHtml(existingSubGroup.name)}"` : 'Add Month / Sub-Group'}</div>
      <form id="subgroup-dialog-form">
        <div class="dialog-content">
          <div class="form-field">
            <label class="form-label">Sub-Group / Month Name * (Max 30 chars)</label>
            <div class="input-wrap">
              <input id="sgd-name" type="text" maxlength="30" class="input-el" placeholder="e.g. October 2026, November 2026" value="${escapeHtml(existingSubGroup?.name || '')}" required />
            </div>
            <div id="sgd-err" class="field-error"></div>
          </div>
          <div class="form-field">
            <label class="form-label">Target Sub-Group Budget (${escapeHtml(currency)}) (Optional)</label>
            <div class="input-wrap">
              <span class="input-prefix currency">${escapeHtml(currency)}</span>
              <input id="sgd-budget" type="number" min="0" step="0.01" class="input-el" placeholder="e.g. 50000" value="${existingSubGroup?.targetBudget != null ? escapeHtml(formatPriceForInput(existingSubGroup.targetBudget)) : ''}" />
            </div>
          </div>
          ${isEdit ? `
            <div class="switch-row">
              <div>
                <div style="font-weight:600;">Pin Sub-Group to Top</div>
                <div class="muted" style="font-size:12px;">Keep this sub-group at the top of the list</div>
              </div>
              <label class="switch">
                <input id="sgd-pin" type="checkbox" ${existingSubGroup.isPinned ? 'checked' : ''} />
                <span class="switch-slider"></span>
              </label>
            </div>
          ` : ''}
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-text" id="sgd-cancel">Cancel</button>
          <button type="submit" class="btn btn-filled">${isEdit ? 'Save' : 'Create'}</button>
        </div>
      </form>
    </div>
    `,
    { centered: true, sheetResponsive: false }
  );

  backdrop.querySelector('#sgd-name').focus();
  backdrop.querySelector('#sgd-cancel').addEventListener('click', close);
  backdrop.querySelector('#subgroup-dialog-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = backdrop.querySelector('#sgd-name').value.trim();
    const errEl = backdrop.querySelector('#sgd-err');
    if (!name) {
      if (errEl) errEl.textContent = 'Please enter sub-group name';
      return;
    }
    const budgetRaw = backdrop.querySelector('#sgd-budget').value.trim();
    const budget = budgetRaw !== '' ? parseFloat(budgetRaw) : null;

    if (isEdit) {
      const isPinned = Boolean(backdrop.querySelector('#sgd-pin')?.checked);
      store.updateSubGroup(existingSubGroup.id, {
        name,
        targetBudget: !Number.isNaN(budget) ? budget : null,
        isPinned,
      });
    } else {
      const activeGroup = store.getActiveGroup();
      if (activeGroup) {
        store.addSubGroup({
          groupId: activeGroup.id,
          name,
          targetBudget: !Number.isNaN(budget) ? budget : null,
        });
      }
    }
    close();
  });
}

export function openMoveGroupDialog(sourceGroup) {
  const otherGroups = store.getRegularGroups().filter((g) => g.id !== sourceGroup.id);
  if (otherGroups.length === 0) {
    showToast('No other groups available to move into.');
    return;
  }

  const { backdrop, close } = openModal(
    `
    <div class="dialog-box" role="dialog" aria-modal="true">
      <div class="dialog-header">Move "${escapeHtml(sourceGroup.name)}"</div>
      <div class="dialog-content">
        <p style="margin:0 0 12px;">Convert "${escapeHtml(sourceGroup.name)}" into a Sub-Group under:</p>
        <div class="form-field">
          <label class="form-label">Target Parent Group</label>
          <div class="input-wrap">
            <select id="mg-target" class="input-el">
              ${otherGroups.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-text" id="mg-cancel">Cancel</button>
        <button type="button" class="btn btn-filled" id="mg-confirm">Move Group</button>
      </div>
    </div>
    `,
    { centered: true, sheetResponsive: false }
  );

  backdrop.querySelector('#mg-cancel').addEventListener('click', close);
  backdrop.querySelector('#mg-confirm').addEventListener('click', () => {
    const targetId = backdrop.querySelector('#mg-target').value;
    const targetGroup = otherGroups.find((g) => g.id === targetId);
    store.moveGroupToParent(sourceGroup.id, targetId);
    close();
    showToast(`Moved "${sourceGroup.name}" into "${targetGroup?.name || ''}" as a Sub-Group!`);
  });
}

// ---------------------------------------------------------------------------
// GROUP SELECTOR BOTTOM SHEET
// ---------------------------------------------------------------------------

export function openGroupSelectorSheet() {
  const activeGroup = store.getActiveGroup();
  let searchQuery = '';
  let openMenuGroupId = null;

  const { backdrop, close } = openModal(`<div class="bottom-sheet" role="dialog" aria-modal="true"></div>`);
  const sheet = backdrop.querySelector('.bottom-sheet');

  sheet.addEventListener('click', (e) => {
    if (openMenuGroupId && !e.target.closest('.gs-actions')) {
      openMenuGroupId = null;
      render();
    }
  });

  function render() {
    const groups = store.getRegularGroups();
    const filtered = groups.filter((g) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        g.name.toLowerCase().includes(q) ||
        (g.description && g.description.toLowerCase().includes(q))
      );
    });

    sheet.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-body">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <h2 style="margin:0; font-size:20px; font-weight:700;">Select Group (${groups.length})</h2>
          <button type="button" id="gs-add-btn" class="icon-btn" title="Add Group">
            ${iconSvg('add_circle_outline', 22)}
          </button>
        </div>

        <div class="form-field">
          <div class="input-wrap" style="border-radius:12px;">
            <span class="input-prefix">${iconSvg('search', 18)}</span>
            <input id="gs-search" type="text" class="input-el" placeholder="Search groups by name or description..." value="${escapeHtml(searchQuery)}" />
            ${searchQuery ? `<button type="button" id="gs-clear-search" class="icon-btn xs">${iconSvg('close', 16)}</button>` : ''}
          </div>
        </div>

        <div style="max-height:55vh; overflow-y:auto;">
          ${filtered.length === 0 ? `
            <div class="empty-state" style="padding:32px 12px;">
              <div>No groups found matching "${escapeHtml(searchQuery)}"</div>
            </div>
          ` : filtered.map((group) => {
            const isSelected = group.id === activeGroup?.id;
            const gItems = store.getGroupItems(group.id);
            const plannedTotal = gItems.reduce((s, i) => s + getItemPlannedTotal(i), 0);
            const hasBudget = group.targetBudget != null && group.targetBudget > 0;
            const menuOpen = openMenuGroupId === group.id;

            return `
              <div class="gs-row" data-gid="${escapeHtml(group.id)}" style="display:flex; align-items:center; gap:12px; padding:10px 6px; border-radius:12px; cursor:pointer; position:relative;">
                <div class="avatar" style="${isSelected ? 'background:var(--md-primary); color:var(--md-on-primary);' : 'background:var(--md-surface-container-highest); color:var(--md-on-surface-variant);'}">
                  ${iconSvg(isSelected ? 'check' : 'folder_outlined', 20)}
                </div>
                <div style="flex:1; min-width:0;">
                  <div style="display:flex; align-items:center; gap:4px; font-weight:${isSelected ? '700' : '500'};">
                    ${group.isPinned ? `<span style="color:var(--md-pin); display:inline-flex;">${iconSvg('push_pin', 14)}</span>` : ''}
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(group.name)}</span>
                  </div>
                  ${group.description ? `<div class="muted" style="font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(group.description)}</div>` : ''}
                  <div style="font-size:12px; font-weight:600; color:${hasBudget ? 'var(--md-primary)' : 'var(--md-on-surface-variant)'};">
                    ${hasBudget ? `Target Budget: ${escapeHtml(formatCurrency(group.targetBudget))}` : `Items Planned: ${escapeHtml(formatCurrency(plannedTotal))}`}
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:2px;" class="gs-actions" data-stop="true">
                  ${isSelected ? `<span style="color:#1e88e5; display:inline-flex; margin-right:4px;">${iconSvg('check_circle', 20)}</span>` : ''}
                  <div class="menu-wrapper">
                    <button type="button" class="icon-btn sm gs-menu-btn" data-gid="${escapeHtml(group.id)}">
                      ${iconSvg('more_vert', 20)}
                    </button>
                    ${menuOpen ? `
                      <div class="dropdown-menu" style="min-width:190px;">
                        <button type="button" class="dropdown-item gs-act" data-act="pin" data-gid="${escapeHtml(group.id)}">
                          ${iconSvg(group.isPinned ? 'push_pin_outlined' : 'push_pin', 18)}
                          <span>${group.isPinned ? 'Unpin Group' : 'Pin Group to Top'}</span>
                        </button>
                        <button type="button" class="dropdown-item gs-act" data-act="edit" data-gid="${escapeHtml(group.id)}">
                          ${iconSvg('edit_outlined', 18)}
                          <span>Edit Group</span>
                        </button>
                        ${groups.length > 1 ? `
                          <button type="button" class="dropdown-item gs-act" data-act="move" data-gid="${escapeHtml(group.id)}">
                            ${iconSvg('drive_file_move', 18)}
                            <span>Move Group To...</span>
                          </button>
                        ` : ''}
                        <button type="button" class="dropdown-item danger gs-act" data-act="delete" data-gid="${escapeHtml(group.id)}">
                          ${iconSvg('delete_outline', 18)}
                          <span>Delete Group</span>
                        </button>
                      </div>
                    ` : ''}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    sheet.querySelector('#gs-add-btn')?.addEventListener('click', () => {
      close();
      openGroupDialog();
    });

    const searchInp = sheet.querySelector('#gs-search');
    searchInp?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      render();
      const el = sheet.querySelector('#gs-search');
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    sheet.querySelector('#gs-clear-search')?.addEventListener('click', () => {
      searchQuery = '';
      render();
    });

    sheet.querySelectorAll('.gs-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-stop="true"]')) return;
        store.selectGroup(row.dataset.gid);
        close();
      });
    });

    sheet.querySelectorAll('.gs-menu-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = btn.dataset.gid;
        openMenuGroupId = openMenuGroupId === gid ? null : gid;
        render();
      });
    });

    sheet.querySelectorAll('.gs-act').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const gid = btn.dataset.gid;
        const act = btn.dataset.act;
        const grp = store.groups.find((g) => g.id === gid);
        if (!grp) return;

        if (act === 'pin') {
          const updated = store.togglePinGroup(gid);
          close();
          showToast(updated?.isPinned ? `Pinned "${grp.name}" to top!` : `Unpinned "${grp.name}"`);
        } else if (act === 'edit') {
          close();
          openGroupDialog({ existingGroup: grp });
        } else if (act === 'move') {
          close();
          openMoveGroupDialog(grp);
        } else if (act === 'delete') {
          close();
          if (store.getRegularGroups().length <= 1) {
            showToast('At least one group must remain.');
            return;
          }
          const ok = await showConfirmDialog({
            title: `Delete "${grp.name}"?`,
            message: 'This will permanently delete this group and all purchase items inside it. Continue?',
            confirmLabel: 'Delete',
            danger: true,
          });
          if (ok) {
            store.deleteGroup(gid);
            showToast(`Group "${grp.name}" deleted.`);
          }
        }
      });
    });
  }

  render();
}

// ---------------------------------------------------------------------------
// READ-ONLY GROUP FINANCIAL SUMMARY SHEET
// ---------------------------------------------------------------------------

export function openGroupDetailsModal() {
  const group = store.getActiveGroup();
  if (!group) return;
  const activeSub = store.getActiveSubGroup();
  const metrics = store.computeFinancialMetrics();
  const subGroups = store.getSubGroupsForGroup(group.id);
  const groupItems = store.getGroupItems(group.id);

  const hasBudget = (activeSub ? activeSub.targetBudget : group.targetBudget) != null;
  const progressPct = Math.min(
    100,
    Math.max(
      0,
      metrics.effectiveGroupBudget > 0
        ? (metrics.totalActualSpent / metrics.effectiveGroupBudget) * 100
        : 0
    )
  );

  const { backdrop, close } = openModal(
    `
    <div class="bottom-sheet" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      <div class="sheet-body">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px;">
          <div style="display:flex; align-items:center; gap:12px; min-width:0;">
            <div class="avatar">${iconSvg('folder_outlined', 22)}</div>
            <div style="min-width:0;">
              <div style="font-size:20px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(group.name)}</div>
              ${activeSub ? `<div style="font-size:12px; font-weight:600; color:var(--md-primary);">Sub-Group: ${escapeHtml(activeSub.name)}</div>` : ''}
            </div>
          </div>
          <span class="bought-pill" style="display:inline-flex; align-items:center; gap:4px; padding:5px 10px; font-size:11px; color:var(--md-outline);">
            ${iconSvg('visibility', 14)} Read-Only
          </span>
        </div>

        <div class="card" style="background:var(--md-surface-container); box-shadow:none; padding:12px; margin-bottom:16px; display:flex; align-items:center; gap:8px;">
          <span class="muted">${iconSvg('description', 18)}</span>
          <span style="${group.description ? '' : 'font-style:italic;'} color:var(--md-on-surface-variant);">
            ${escapeHtml(group.description || 'No group description provided.')}
          </span>
        </div>

        <div style="font-weight:700; margin-bottom:8px;">Budget &amp; Spent Overview</div>
        <div class="card" style="padding:4px 16px; margin-bottom:16px;">
          <div class="metric-row">
            <div class="metric-row-left" style="color:var(--md-primary);">
              ${iconSvg('account_balance_wallet', 18)}
              <span style="color:var(--md-on-surface);">${hasBudget ? 'Total Target Budget' : 'Effective Budget'}</span>
            </div>
            <div class="metric-row-val" style="color:var(--md-primary);">${escapeHtml(formatCurrencyWithDecimals(metrics.effectiveGroupBudget))}</div>
          </div>
          <div class="metric-row">
            <div class="metric-row-left" style="color:var(--md-green);">
              ${iconSvg('check_circle_outline', 18)}
              <span style="color:var(--md-on-surface);">Total Actual Spent</span>
            </div>
            <div class="metric-row-val" style="color:var(--md-green);">${escapeHtml(formatCurrencyWithDecimals(metrics.totalActualSpent))}</div>
          </div>
          <div class="metric-row">
            <div class="metric-row-left" style="color:${metrics.remainingBudget >= 0 ? 'var(--md-primary)' : 'var(--md-error)'};">
              ${iconSvg('pending_actions', 18)}
              <span style="color:var(--md-on-surface);">Remaining Budget</span>
            </div>
            <div class="metric-row-val" style="color:${metrics.remainingBudget >= 0 ? 'var(--md-primary)' : 'var(--md-error)'};">${escapeHtml(formatCurrencyWithDecimals(metrics.remainingBudget))}</div>
          </div>
        </div>

        <div style="font-weight:700; margin-bottom:8px;">Planned Items &amp; Cost</div>
        <div class="card" style="padding:4px 16px; margin-bottom:16px;">
          <div class="metric-row">
            <div class="metric-row-left">
              ${iconSvg('receipt_long', 18)}
              <span>Items Planned Total</span>
            </div>
            <div class="metric-row-val" style="color:${group.targetBudget != null && metrics.itemsPlannedTotal > group.targetBudget ? 'var(--md-orange-text)' : 'var(--md-on-surface)'};">${escapeHtml(formatCurrencyWithDecimals(metrics.itemsPlannedTotal))}</div>
          </div>
          <div class="metric-row">
            <div class="metric-row-left" style="color:var(--md-orange-text);">
              ${iconSvg('shopping_cart', 18)}
              <span style="color:var(--md-on-surface);">Items Unplanned Spent</span>
            </div>
            <div class="metric-row-val" style="color:var(--md-orange-text);">${escapeHtml(formatCurrencyWithDecimals(metrics.unplannedSpent))}</div>
          </div>
          <div class="metric-row">
            <div class="metric-row-left" style="color:var(--md-primary);">
              ${iconSvg('shopping_bag_outlined', 18)}
              <span style="color:var(--md-on-surface);">Items Planned Remaining</span>
            </div>
            <div class="metric-row-val" style="color:var(--md-primary);">${escapeHtml(formatCurrencyWithDecimals(metrics.itemsPlannedRemaining))}</div>
          </div>
        </div>

        <div style="font-weight:700; margin-bottom:8px;">Savings &amp; Adjustments</div>
        <div class="card" style="padding:4px 16px; margin-bottom:16px;">
          <div class="metric-row">
            <div class="metric-row-left" style="color:var(--md-error);">
              ${iconSvg('trending_up', 18)}
              <span style="color:var(--md-on-surface);">Over Spent Amount</span>
            </div>
            <div class="metric-row-val" style="color:var(--md-error);">${escapeHtml(formatCurrencyWithDecimals(metrics.itemsOverSpentTotal))}</div>
          </div>
          <div class="metric-row">
            <div class="metric-row-left" style="color:var(--md-green);">
              ${iconSvg('check_circle_outline', 18)}
              <span style="color:var(--md-on-surface);">Items Saved Amount</span>
            </div>
            <div class="metric-row-val" style="color:var(--md-green);">${escapeHtml(formatCurrencyWithDecimals(metrics.itemsSavedTotal))}</div>
          </div>
          <div class="metric-row">
            <div class="metric-row-left" style="color:${metrics.totalSaved >= 0 ? 'var(--md-green)' : 'var(--md-orange-text)'};">
              ${iconSvg('savings_outlined', 18)}
              <span style="color:var(--md-on-surface);">Total Saved Amount</span>
            </div>
            <div class="metric-row-val" style="color:${metrics.totalSaved >= 0 ? 'var(--md-green)' : 'var(--md-orange-text)'};">${escapeHtml(formatCurrencyWithDecimals(metrics.totalSaved))}</div>
          </div>
        </div>

        <div class="card" style="padding:16px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; font-weight:700; margin-bottom:8px;">
            <span>Budget Utilization</span>
            <span style="color:var(--md-primary);">${progressPct.toFixed(1)}%</span>
          </div>
          <div style="height:8px; border-radius:6px; background:var(--md-primary-container); overflow:hidden;">
            <div style="height:100%; width:${progressPct}%; background:var(--md-primary);"></div>
          </div>
          <div style="display:flex; justify-content:space-between; margin-top:12px; font-size:12px;">
            <span class="muted">Purchases Progress:</span>
            <strong>${metrics.purchasedCount} of ${metrics.totalCount} bought</strong>
          </div>
        </div>

        ${subGroups.length > 0 ? `
          <div style="font-weight:700; margin-bottom:8px;">Sub-Groups / Months Summary (${subGroups.length})</div>
          <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:16px;">
            ${subGroups.map((sg) => {
              const sgItems = groupItems.filter((i) => i.subGroupId === sg.id);
              const sgPlanned = sgItems.reduce((s, i) => s + getItemPlannedTotal(i), 0);
              const sgEff = sg.targetBudget ?? sgPlanned;
              const sgSpent = sgItems
                .filter((i) => getItemPurchasedQuantity(i) > 0 || i.isCompleted)
                .reduce((s, i) => s + getItemActualTotal(i), 0);
              const sgRem = sgEff - sgSpent;
              return `
                <div class="card" style="padding:10px 12px; display:flex; align-items:center; gap:10px;">
                  <div class="avatar sm">${iconSvg('folder_special', 14)}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-weight:700; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(sg.name)}</div>
                    <div class="muted" style="font-size:11px;">
                      Target: ${escapeHtml(formatCurrencyWithDecimals(sgEff))} &bull; Spent: ${escapeHtml(formatCurrencyWithDecimals(sgSpent))}
                    </div>
                  </div>
                  <div style="font-weight:700; font-size:12px; color:${sgRem >= 0 ? 'var(--md-green)' : 'var(--md-error)'};">
                    Rem: ${escapeHtml(formatCurrencyWithDecimals(sgRem))}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        <button type="button" id="gd-close-btn" class="btn btn-outlined btn-block">Close Overview</button>
      </div>
    </div>
    `
  );

  backdrop.querySelector('#gd-close-btn').addEventListener('click', close);
}

// ---------------------------------------------------------------------------
// CURRENCY SETTINGS DIALOG
// ---------------------------------------------------------------------------

export function openCurrencySettingsDialog() {
  let selected = getCurrencySymbol();

  const { backdrop, close } = openModal(`<div class="dialog-box" role="dialog" aria-modal="true"></div>`, {
    centered: true,
    sheetResponsive: false,
  });
  const box = backdrop.querySelector('.dialog-box');

  function render() {
    box.innerHTML = `
      <div class="dialog-header" style="justify-content:flex-start; gap:8px;">
        <span style="color:#1e88e5; display:inline-flex;">${iconSvg('currency_exchange', 22)}</span>
        <span>Select Currency Symbol</span>
      </div>
      <div class="dialog-content">
        ${SUPPORTED_CURRENCIES.map((c) => {
          const isSel = c.symbol === selected;
          return `
            <label style="display:flex; align-items:center; gap:12px; padding:10px 4px; cursor:pointer; font-weight:${isSel ? '700' : '400'}; color:${isSel ? 'var(--md-primary)' : 'inherit'};">
              <input type="radio" name="currency-choice" value="${escapeHtml(c.symbol)}" ${isSel ? 'checked' : ''} style="accent-color:var(--md-primary); width:18px; height:18px;" />
              <span>${escapeHtml(c.name)}</span>
            </label>
          `;
        }).join('')}
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-text" id="cur-cancel">Cancel</button>
        <button type="button" class="btn btn-filled" id="cur-apply">Apply</button>
      </div>
    `;

    box.querySelectorAll('input[name="currency-choice"]').forEach((r) => {
      r.addEventListener('change', (e) => {
        selected = e.target.value;
        render();
      });
    });

    box.querySelector('#cur-cancel').addEventListener('click', close);
    box.querySelector('#cur-apply').addEventListener('click', () => {
      store.setCurrency(selected);
      close();
      showToast(`Currency symbol updated to "${selected}"`);
    });
  }

  render();
}

// ---------------------------------------------------------------------------
// COPY FROM TEMPLATE DIALOG
// ---------------------------------------------------------------------------

export function openCopyFromTemplateDialog({ preSelectedSubGroupId = null, onManageTemplates = null } = {}) {
  const activeGroup = store.getActiveGroup();
  if (!activeGroup) return;
  const templateGroups = store.getTemplateGroups();
  if (templateGroups.length === 0) return;

  let selectedTemplateId = templateGroups[0].id;
  let targetSubGroupId = preSelectedSubGroupId ?? store.getActiveSubGroup()?.id ?? null;
  let templateItems = store.getTemplateItems(selectedTemplateId);
  let selectedItemIds = new Set(templateItems.map((i) => i.id));

  const subGroups = store.getSubGroupsForGroup(activeGroup.id);

  const { backdrop, close } = openModal(`<div class="dialog-box" style="max-width:520px;" role="dialog" aria-modal="true"></div>`, {
    centered: true,
    sheetResponsive: false,
  });
  const box = backdrop.querySelector('.dialog-box');

  function render() {
    const allSelected = templateItems.length > 0 && selectedItemIds.size === templateItems.length;

    box.innerHTML = `
      <div class="dialog-header">
        <span>Copy from Template</span>
        ${onManageTemplates ? `
          <button type="button" id="ct-manage" class="icon-btn sm" title="Manage Templates">
            ${iconSvg('settings', 20)}
          </button>
        ` : ''}
      </div>
      <div class="dialog-content">
        <p style="margin:0 0 12px;">Select template preset to copy items into "<strong>${escapeHtml(activeGroup.name)}</strong>":</p>

        <div class="form-field">
          <label class="form-label">Template Preset</label>
          <div class="input-wrap">
            <span class="input-prefix">${iconSvg('copy_outlined', 18)}</span>
            <select id="ct-template" class="input-el">
              ${templateGroups.map((tg) => `<option value="${escapeHtml(tg.id)}" ${tg.id === selectedTemplateId ? 'selected' : ''}>${escapeHtml(tg.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        ${subGroups.length > 0 ? `
          <div class="form-field">
            <label class="form-label">Target Month / Sub-Group</label>
            <div class="input-wrap">
              <span class="input-prefix">${iconSvg('folder_special', 18)}</span>
              <select id="ct-subgroup" class="input-el">
                <option value="">Main Group (All Months/Items)</option>
                ${subGroups.map((sg) => `<option value="${escapeHtml(sg.id)}" ${sg.id === targetSubGroupId ? 'selected' : ''}>${escapeHtml(sg.name)}</option>`).join('')}
              </select>
            </div>
          </div>
        ` : ''}

        <div style="display:flex; align-items:center; justify-content:space-between; margin:10px 0 6px;">
          <strong>Items (${selectedItemIds.size}/${templateItems.length})</strong>
          <button type="button" id="ct-toggle-all" class="btn btn-text btn-sm">
            ${allSelected ? 'Deselect All' : 'Select All'}
          </button>
        </div>

        <div style="max-height:240px; overflow-y:auto; border:1px solid var(--md-outline-variant); border-radius:10px;">
          ${templateItems.length === 0 ? `
            <div class="muted" style="padding:20px; text-align:center;">No items in this template preset.</div>
          ` : templateItems.map((item) => `
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; border-bottom:1px solid rgba(128,128,128,0.12); cursor:pointer;">
              <input type="checkbox" class="item-checkbox ct-item-chk" data-id="${escapeHtml(item.id)}" ${selectedItemIds.has(item.id) ? 'checked' : ''} />
              <div style="flex:1; min-width:0;">
                <div style="font-weight:600;">${escapeHtml(item.name)}</div>
                <div class="muted" style="font-size:12px;">
                  Qty: ${item.quantity} &bull; ${escapeHtml(formatCurrency(item.plannedPrice))} &bull; ${escapeHtml(item.category)}
                </div>
              </div>
            </label>
          `).join('')}
        </div>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-text" id="ct-cancel">Cancel</button>
        <button type="button" class="btn btn-filled" id="ct-copy" ${selectedItemIds.size === 0 ? 'disabled' : ''}>
          ${iconSvg('copy_outlined', 16)} Copy to Selected Sub-Group
        </button>
      </div>
    `;

    box.querySelector('#ct-manage')?.addEventListener('click', () => {
      close();
      onManageTemplates?.();
    });

    box.querySelector('#ct-template')?.addEventListener('change', (e) => {
      selectedTemplateId = e.target.value;
      templateItems = store.getTemplateItems(selectedTemplateId);
      selectedItemIds = new Set(templateItems.map((i) => i.id));
      render();
    });

    box.querySelector('#ct-subgroup')?.addEventListener('change', (e) => {
      targetSubGroupId = e.target.value || null;
    });

    box.querySelector('#ct-toggle-all')?.addEventListener('click', () => {
      if (selectedItemIds.size === templateItems.length) {
        selectedItemIds.clear();
      } else {
        selectedItemIds = new Set(templateItems.map((i) => i.id));
      }
      render();
    });

    box.querySelectorAll('.ct-item-chk').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const id = e.target.dataset.id;
        if (e.target.checked) selectedItemIds.add(id);
        else selectedItemIds.delete(id);
        render();
      });
    });

    box.querySelector('#ct-cancel').addEventListener('click', close);
    box.querySelector('#ct-copy').addEventListener('click', () => {
      const toCopy = templateItems.filter((i) => selectedItemIds.has(i.id));
      close();
      const { addedIds, copiedCount, skippedCount } = store.copyTemplateItemsToGroup(
        toCopy,
        activeGroup.id,
        targetSubGroupId
      );

      if (copiedCount === 0) {
        showToast('All selected template items already exist in the target list.');
        return;
      }

      const destName =
        (targetSubGroupId && subGroups.find((sg) => sg.id === targetSubGroupId)?.name) ||
        activeGroup.name;
      const msg =
        skippedCount > 0
          ? `Copied ${copiedCount} items into "${destName}" (${skippedCount} duplicate${skippedCount > 1 ? 's' : ''} skipped)!`
          : `Copied ${copiedCount} template items into "${destName}"!`;

      showToast(msg, {
        actionLabel: 'UNDO',
        duration: 5000,
        onAction: () => store.removeItemsByIds(addedIds),
      });
    });
  }

  render();
}

export { openModal };
