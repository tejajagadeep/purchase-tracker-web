import {
  DEFAULT_CATEGORIES,
  SELECTABLE_CATEGORY_ICONS,
  resolveCategoryIconKey,
  sortCategoriesList,
} from '../constants.js';
import { store } from '../store.js';
import { categoryIconSvg, escapeHtml, iconSvg } from './icons.js';
import { openModal, showConfirmDialog, showToast } from './modals.js';

export function renderCategoriesView(container, { navigate }) {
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

  function paint() {
    const categories = store.categories;

    container.innerHTML = `
      <div class="app-shell">
        <header class="app-bar">
          <div class="app-bar-inner">
            <button type="button" id="cat-back-btn" class="icon-btn" title="Back">${iconSvg('arrow_back', 22)}</button>
            <h1 class="app-bar-title">Manage Categories</h1>
            <div class="app-bar-actions">
              <button type="button" id="cat-reset-btn" class="icon-btn" title="Reset to Defaults">
                ${iconSvg('restart_alt', 22)}
              </button>
            </div>
          </div>
        </header>

        <main class="main-content">
          <div class="list-stack" style="padding-top:12px;">
            ${categories.map((cat, index) => `
              <div class="card" style="padding:10px 14px; display:flex; align-items:center; gap:12px;">
                <button type="button" class="avatar cat-icon-btn" data-cat="${escapeHtml(cat)}" style="border:none; cursor:pointer;" title="Tap icon to change">
                  ${categoryIconSvg(cat, store.customIcons, 20)}
                </button>
                <div style="flex:1; min-width:0;">
                  <div style="font-weight:600;">${escapeHtml(cat)}</div>
                  <div class="muted" style="font-size:11px;">Tap icon to change</div>
                </div>
                <button type="button" class="icon-btn sm cat-edit-btn" data-idx="${index}" title="Edit Name">
                  ${iconSvg('edit_outlined', 20)}
                </button>
                <button type="button" class="icon-btn sm cat-del-btn" data-idx="${index}" style="color:var(--md-error);" title="Delete Category">
                  ${iconSvg('delete_outline', 20)}
                </button>
              </div>
            `).join('')}
          </div>
        </main>

        <button type="button" id="cat-fab" class="fab">
          ${iconSvg('add', 20)} <span>Add Category</span>
        </button>
      </div>
    `;

    container.querySelector('#cat-back-btn').addEventListener('click', () => navigate('home'));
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

  paint();
}
