import { formatCurrency, getCurrencySymbol } from '../formatters.js';
import { store } from '../store.js';
import { bindAppShellEvents, renderAppShell } from './components.js';
import { categoryIconSvg, escapeHtml, iconSvg } from './icons.js';
import { openModal, showConfirmDialog, showToast } from './modals.js';

export function renderTemplatesView(container, { navigate }) {
  let templateGroups = store.getTemplateGroups();
  let selectedTemplateId = templateGroups[0]?.id || null;

  function openNewTemplateGroupDialog() {
    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" role="dialog" aria-modal="true">
        <div class="dialog-header">New Template Preset</div>
        <form id="ntg-form">
          <div class="dialog-content">
            <div class="form-field">
              <label class="form-label">Template Name * (Max 30 chars)</label>
              <div class="input-wrap">
                <input id="ntg-name" type="text" maxlength="30" class="input-el" placeholder="e.g. Camping Trip Template" required />
              </div>
              <div id="ntg-err" class="field-error"></div>
            </div>
          </div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-text" id="ntg-cancel">Cancel</button>
            <button type="submit" class="btn btn-filled">Create</button>
          </div>
        </form>
      </div>
      `,
      { centered: true, sheetResponsive: false }
    );

    backdrop.querySelector('#ntg-name').focus();
    backdrop.querySelector('#ntg-cancel').addEventListener('click', close);
    backdrop.querySelector('#ntg-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = backdrop.querySelector('#ntg-name').value.trim();
      const errEl = backdrop.querySelector('#ntg-err');
      if (!name) {
        if (errEl) errEl.textContent = 'Please enter template name';
        return;
      }
      const newGroup = store.addTemplateGroup(name);
      templateGroups = store.getTemplateGroups();
      selectedTemplateId = newGroup.id;
      close();
      paint();
    });
  }

  function openAddTemplateItemDialog() {
    const currency = getCurrencySymbol();
    const categories = store.categories;

    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" role="dialog" aria-modal="true">
        <div class="dialog-header">Add Template Item</div>
        <form id="ati-form">
          <div class="dialog-content">
            <div class="form-field">
              <label class="form-label">Item Name *</label>
              <div class="input-wrap">
                <input id="ati-name" type="text" class="input-el" placeholder="e.g. Gym Fee, Dosa, Fuel" required />
              </div>
            </div>
            <div class="form-row">
              <div class="form-field" style="flex:1;">
                <label class="form-label">Qty *</label>
                <div class="input-wrap">
                  <input id="ati-qty" type="number" min="1" max="999999" value="1" class="input-el" required />
                </div>
              </div>
              <div class="form-field" style="flex:2;">
                <label class="form-label" id="ati-price-lbl">Planned Price (${escapeHtml(currency)}) *</label>
                <div class="input-wrap">
                  <span class="input-prefix currency">${escapeHtml(currency)}</span>
                  <input id="ati-price" type="number" min="0" step="0.01" class="input-el" required />
                </div>
              </div>
            </div>
            <div class="form-field">
              <label class="form-label">Category</label>
              <div class="input-wrap">
                <select id="ati-cat" class="input-el">
                  ${categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-field">
              <label class="form-label">Notes (Optional)</label>
              <div class="input-wrap">
                <input id="ati-notes" type="text" class="input-el" />
              </div>
            </div>
            <div id="ati-err" class="field-error"></div>
          </div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-text" id="ati-cancel">Cancel</button>
            <button type="submit" class="btn btn-filled">Add</button>
          </div>
        </form>
      </div>
      `,
      { centered: true, sheetResponsive: false }
    );

    const qtyEl = backdrop.querySelector('#ati-qty');
    const priceEl = backdrop.querySelector('#ati-price');
    const lblEl = backdrop.querySelector('#ati-price-lbl');

    function updatePriceLabel() {
      const q = Math.max(1, parseInt(qtyEl.value, 10) || 1);
      const p = parseFloat(priceEl.value) || 0;
      lblEl.textContent =
        q > 1 && q * p > 0
          ? `Planned Price (${currency}) * (${formatCurrency(q * p)})`
          : `Planned Price (${currency}) *`;
    }

    qtyEl.addEventListener('input', updatePriceLabel);
    priceEl.addEventListener('input', updatePriceLabel);
    backdrop.querySelector('#ati-name').focus();
    backdrop.querySelector('#ati-cancel').addEventListener('click', close);

    backdrop.querySelector('#ati-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!selectedTemplateId) return;
      const errEl = backdrop.querySelector('#ati-err');
      const cleanName = backdrop.querySelector('#ati-name').value.trim();
      if (!cleanName) {
        if (errEl) errEl.textContent = 'Please enter item name';
        return;
      }
      const parsedQty = parseInt(qtyEl.value, 10);
      if (Number.isNaN(parsedQty) || parsedQty < 1) {
        if (errEl) errEl.textContent = 'Quantity must be at least 1';
        return;
      }
      const parsedPrice = parseFloat(priceEl.value);
      if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
        if (errEl) errEl.textContent = 'Please enter a valid non-negative price';
        return;
      }
      const currentItems = store.getTemplateItems(selectedTemplateId);
      if (currentItems.some((i) => i.name.trim().toLowerCase() === cleanName.toLowerCase())) {
        if (errEl) errEl.textContent = `An item named "${cleanName}" already exists in this template preset.`;
        return;
      }

      store.addTemplateItem(selectedTemplateId, {
        name: cleanName,
        quantity: parsedQty,
        plannedPrice: parsedPrice,
        category: backdrop.querySelector('#ati-cat').value,
        notes: backdrop.querySelector('#ati-notes').value.trim() || null,
      });
      close();
      paint();
    });
  }

  function paint() {
    templateGroups = store.getTemplateGroups();
    if (!templateGroups.some((g) => g.id === selectedTemplateId)) {
      selectedTemplateId = templateGroups[0]?.id || null;
    }
    const selectedTemplate = templateGroups.find((g) => g.id === selectedTemplateId) || null;
    const templateItems = selectedTemplate ? store.getTemplateItems(selectedTemplate.id) : [];

    const headerActionsHtml = `
      <button type="button" id="tmpl-del-group-btn" class="icon-btn" style="color:var(--md-error);" title="Delete Master Template Preset">
        ${iconSvg('delete_outline', 20)}
      </button>
      <button type="button" id="tmpl-add-group-btn" class="icon-btn" title="New Template Preset">
        ${iconSvg('add_circle_outline', 20)}
      </button>
    `;

    const bodyHtml = `
      <div class="page-padding">
        <div class="card" style="padding:16px; margin-bottom:16px;">
          <div class="form-field" style="margin-bottom:0;">
            <label class="form-label">Select Master Template Preset</label>
            <div class="input-wrap">
              <span class="input-prefix">${iconSvg('copy_outlined', 18)}</span>
              <select id="tmpl-group-select" class="input-el">
                ${templateGroups.map((tg) => `<option value="${escapeHtml(tg.id)}" ${tg.id === selectedTemplateId ? 'selected' : ''}>${escapeHtml(tg.name)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <div class="section-header" style="padding-left:0; padding-right:0;">
          <h2 class="section-title">Template Items (${templateItems.length})</h2>
          <button type="button" id="tmpl-add-item-top" class="btn btn-text btn-sm">
            ${iconSvg('add', 18)} Add Item
          </button>
        </div>

        ${templateItems.length === 0 ? `
          <div class="empty-state" style="margin:8px 0;">
            ${iconSvg('copy_outlined', 44)}
            <div>No items in this template.<br />Tap "+ Add Template Item" to add master items.</div>
          </div>
        ` : `
          <div class="responsive-grid-2" style="padding:0;">
            ${templateItems.map((item) => `
              <div class="card" style="padding:12px 14px; display:flex; align-items:center; gap:12px;">
                <div class="avatar sm">${categoryIconSvg(item.category, store.customIcons, 18)}</div>
                <div style="flex:1; min-width:0;">
                  <div style="font-weight:700;">${escapeHtml(item.name)}</div>
                  <div class="muted tabular-nums" style="font-size:12px;">
                    Qty: ${item.quantity} &bull; ${escapeHtml(formatCurrency(item.plannedPrice))} &bull; ${escapeHtml(item.category)}
                  </div>
                </div>
                <button type="button" class="icon-btn sm tmpl-del-item" data-id="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}" style="color:var(--md-error);" title="Delete Item">
                  ${iconSvg('delete_outline', 20)}
                </button>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

    const fabHtml = `
      <button type="button" id="tmpl-fab" class="fab">
        ${iconSvg('add', 20)} <span>Add Template Item</span>
      </button>
    `;

    container.innerHTML = renderAppShell({
      activeRoute: 'templates',
      title: 'Manage Master Templates',
      showBack: true,
      backBtnId: 'tmpl-back-btn',
      headerActionsHtml,
      bodyHtml,
      fabHtml,
    });

    bindAppShellEvents(container, { navigate });

    container.querySelector('#tmpl-group-select').addEventListener('change', (e) => {
      selectedTemplateId = e.target.value;
      paint();
    });
    container.querySelector('#tmpl-add-group-btn').addEventListener('click', openNewTemplateGroupDialog);
    container.querySelector('#tmpl-add-item-top').addEventListener('click', openAddTemplateItemDialog);
    container.querySelector('#tmpl-fab').addEventListener('click', openAddTemplateItemDialog);

    container.querySelector('#tmpl-del-group-btn').addEventListener('click', async () => {
      if (!selectedTemplate) return;
      if (templateGroups.length <= 1) {
        showToast('At least one master template must remain.');
        return;
      }
      const ok = await showConfirmDialog({
        title: `Delete Template "${selectedTemplate.name}"?`,
        message: 'Are you sure you want to delete this master template preset and all items inside it?',
        confirmLabel: 'Delete Preset',
        danger: true,
      });
      if (ok) {
        store.deleteGroup(selectedTemplate.id);
        templateGroups = store.getTemplateGroups();
        selectedTemplateId = templateGroups[0]?.id || null;
        showToast(`Deleted template preset "${selectedTemplate.name}".`);
        paint();
      }
    });

    container.querySelectorAll('.tmpl-del-item').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const name = btn.dataset.name;
        const ok = await showConfirmDialog({
          title: `Delete "${name}"?`,
          message: `Are you sure you want to delete "${name}" from this template?`,
          confirmLabel: 'Delete',
          danger: true,
        });
        if (ok) {
          store.deleteItem(id);
          showToast(`Deleted "${name}" from template.`);
          paint();
        }
      });
    });
  }

  paint();
}
