import {
  DEFAULT_CATEGORIES,
  SELECTABLE_CATEGORY_ICONS,
  resolveCategoryIconKey,
  sortCategoriesList,
} from '../constants.js';
import { store } from '../store.js';
import { bindAppShellEvents, renderAppShell } from './components.js';
import { categoryIconSvg, escapeHtml, iconSvg } from './icons.js';
import { openModal, showConfirmDialog, showToast } from './modals.js';

export function renderCategoriesView(container, { navigate }) {
  let filterQuery = '';

  function openIconPicker(category) {
    const currentKey = resolveCategoryIconKey(category, store.customIcons);
    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" role="dialog" aria-modal="true">
        <div class="dialog-header">Select Icon for "${escapeHtml(category)}"</div>
        <div class="dialog-content">
          <div class="icon-grid">
            ${SELECTABLE_CATEGORY_ICONS.map((iconKey) => `
              <button type="button" class="icon-grid-item ${iconKey === currentKey ? 'selected' : ''}" data-icon="${iconKey}">
                ${iconSvg(iconKey, 22)}
              </button>
            `).join('')}
          </div>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-text" id="icp-close">Close</button>
        </div>
      </div>
      `,
      { centered: true, sheetResponsive: false }
    );

    backdrop.querySelector('#icp-close').addEventListener('click', close);
    backdrop.querySelectorAll('.icon-grid-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.setCategoryIcon(category, btn.dataset.icon);
        close();
        paint();
      });
    });
  }

  function openAddCategoryDialog() {
    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" role="dialog" aria-modal="true">
        <div class="dialog-header">Add New Category</div>
        <form id="acd-form">
          <div class="dialog-content">
            <div class="form-field">
              <label class="form-label">Category Name</label>
              <div class="input-wrap">
                <input id="acd-name" type="text" class="input-el" placeholder="e.g. Fuel & Travel" required />
              </div>
              <div id="acd-err" class="field-error"></div>
            </div>
          </div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-text" id="acd-cancel">Cancel</button>
            <button type="submit" class="btn btn-filled">Add</button>
          </div>
        </form>
      </div>
      `,
      { centered: true, sheetResponsive: false }
    );

    backdrop.querySelector('#acd-name').focus();
    backdrop.querySelector('#acd-cancel').addEventListener('click', close);
    backdrop.querySelector('#acd-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = backdrop.querySelector('#acd-name').value.trim();
      const errEl = backdrop.querySelector('#acd-err');
      if (!name) {
        errEl.textContent = 'Please enter category name';
        return;
      }
      if (store.categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
        errEl.textContent = 'Category already exists';
        return;
      }
      store.setCategories([...store.categories, name]);
      close();
      showToast(`Category "${name}" added!`);
      paint();
    });
  }

  function openEditCategoryDialog(index) {
    const oldName = store.categories[index];
    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" role="dialog" aria-modal="true">
        <div class="dialog-header">Edit Category</div>
        <form id="ecd-form">
          <div class="dialog-content">
            <div class="form-field">
              <label class="form-label">Category Name</label>
              <div class="input-wrap">
                <input id="ecd-name" type="text" class="input-el" value="${escapeHtml(oldName)}" required />
              </div>
              <div id="ecd-err" class="field-error"></div>
            </div>
          </div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-text" id="ecd-cancel">Cancel</button>
            <button type="submit" class="btn btn-filled">Save</button>
          </div>
        </form>
      </div>
      `,
      { centered: true, sheetResponsive: false }
    );

    backdrop.querySelector('#ecd-name').focus();
    backdrop.querySelector('#ecd-cancel').addEventListener('click', close);
    backdrop.querySelector('#ecd-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const newName = backdrop.querySelector('#ecd-name').value.trim();
      const errEl = backdrop.querySelector('#ecd-err');
      if (!newName) {
        errEl.textContent = 'Please enter category name';
        return;
      }
      if (
        newName.toLowerCase() !== oldName.toLowerCase() &&
        store.categories.some((c) => c.toLowerCase() === newName.toLowerCase())
      ) {
        errEl.textContent = 'Category already exists';
        return;
      }
      if (newName !== oldName) {
        const updated = [...store.categories];
        updated[index] = newName;
        store.setCategories(updated, oldName, newName);
        showToast(`Updated to "${newName}"`);
      }
      close();
      paint();
    });
  }

  function renderCategoryList() {
    const categories = store.categories;
    const q = filterQuery.trim().toLowerCase();
    const filtered = categories
      .map((cat, index) => ({ cat, index }))
      .filter((entry) => !q || entry.cat.toLowerCase().includes(q));

    if (filtered.length === 0) {
      return `
        <div class="empty-state" style="margin:8px 0;">
          <div>No categories match "${escapeHtml(filterQuery)}"</div>
        </div>
      `;
    }

    return `
      <div class="responsive-grid-2" style="padding:0;">
        ${filtered.map(({ cat, index }) => `
          <div class="card" style="padding:10px 14px; display:flex; align-items:center; gap:12px;">
            <button type="button" class="avatar cat-icon-btn" data-cat="${escapeHtml(cat)}" style="border:none; cursor:pointer;" title="Tap icon to change">
              ${categoryIconSvg(cat, store.customIcons, 20)}
            </button>
            <div style="flex:1; min-width:0;">
              <div style="font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(cat)}</div>
              <div class="muted" style="font-size:11px;">Tap icon to change</div>
            </div>
            <button type="button" class="icon-btn sm cat-edit-btn" data-idx="${index}" title="Edit Name">
              ${iconSvg('edit_outlined', 19)}
            </button>
            <button type="button" class="icon-btn sm cat-del-btn" data-idx="${index}" style="color:var(--md-error);" title="Delete Category">
              ${iconSvg('delete_outline', 19)}
            </button>
          </div>
        `).join('')}
      </div>
    `;
  }

  function bindCategoryEvents() {
    container.querySelectorAll('.cat-icon-btn').forEach((btn) => {
      btn.addEventListener('click', () => openIconPicker(btn.dataset.cat));
    });

    container.querySelectorAll('.cat-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => openEditCategoryDialog(Number(btn.dataset.idx)));
    });

    container.querySelectorAll('.cat-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const index = Number(btn.dataset.idx);
        const catName = store.categories[index];
        if (store.categories.length <= 1) {
          showToast('At least one category is required.');
          return;
        }
        const ok = await showConfirmDialog({
          title: `Delete "${catName}"?`,
          message:
            'Any purchase items assigned to this category will be reassigned to "Other" (or the first available category). Continue?',
          confirmLabel: 'Delete',
          danger: true,
        });
        if (ok) {
          const updated = store.categories.filter((_, i) => i !== index);
          const fallback = updated.includes('Other') ? 'Other' : updated[0];
          store.setCategories(updated, catName, fallback);
          showToast(`Deleted "${catName}"`);
          paint();
        }
      });
    });
  }

  function paint() {
    const headerActionsHtml = `
      <button type="button" id="cat-reset-btn" class="icon-btn" title="Reset to Defaults">
        ${iconSvg('restart_alt', 20)}
      </button>
    `;

    const bodyHtml = `
      <div class="page-padding">
        <div class="form-field">
          <div class="search-input-box">
            <span class="muted" style="display:inline-flex;">${iconSvg('search', 18)}</span>
            <input id="cat-search" type="text" placeholder="Filter categories (${store.categories.length})..." value="${escapeHtml(filterQuery)}" />
          </div>
        </div>
        <div id="cat-list-root">
          ${renderCategoryList()}
        </div>
      </div>
    `;

    const fabHtml = `
      <button type="button" id="cat-fab" class="fab">
        ${iconSvg('add', 20)} <span>Add Category</span>
      </button>
    `;

    container.innerHTML = renderAppShell({
      activeRoute: 'categories',
      title: 'Manage Categories',
      showBack: true,
      backBtnId: 'cat-back-btn',
      headerActionsHtml,
      bodyHtml,
      fabHtml,
    });

    bindAppShellEvents(container, { navigate });
    bindCategoryEvents();

    container.querySelector('#cat-search').addEventListener('input', (e) => {
      filterQuery = e.target.value;
      container.querySelector('#cat-list-root').innerHTML = renderCategoryList();
      bindCategoryEvents();
    });

    container.querySelector('#cat-fab').addEventListener('click', openAddCategoryDialog);

    container.querySelector('#cat-reset-btn').addEventListener('click', async () => {
      const ok = await showConfirmDialog({
        title: 'Reset Categories',
        message: 'Reset categories list back to default categories?',
        confirmLabel: 'Reset',
        danger: true,
      });
      if (ok) {
        store.setCategories(sortCategoriesList(DEFAULT_CATEGORIES));
        showToast('Categories reset to default!');
        paint();
      }
    });
  }

  paint();
}
