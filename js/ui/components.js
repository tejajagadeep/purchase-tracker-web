import { APP_CONSTANTS } from '../constants.js';
import { getCurrencySymbol } from '../formatters.js';
import { store } from '../store.js';
import { escapeHtml, iconSvg } from './icons.js';
import { openCurrencySettingsDialog, showConfirmDialog, showToast } from './modals.js';

export function renderSyncPillHtml(id = 'shell-sync-pill') {
  const st = store.syncStatus;
  let label = 'Synced';
  let icon = `<span class="sync-dot"></span>`;

  if (st === 'saving') {
    label = 'Saving...';
    icon = iconSvg('sync', 13, 'spin');
  } else if (st === 'syncing') {
    label = 'Syncing...';
    icon = iconSvg('sync', 13, 'spin');
  } else if (st === 'error') {
    label = store.hasPendingWrite ? 'Unsynced changes' : 'Sync Error';
    icon = iconSvg('warning_amber', 13);
  } else if (st === 'offline') {
    label = store.hasPendingWrite ? 'Offline • Unsynced' : 'Offline';
  } else if (store.hasPendingWrite) {
    label = 'Unsynced changes';
    icon = iconSvg('warning_amber', 13);
  }

  const title = store.syncError
    ? `Sync Error: ${store.syncError} (Click to retry)`
    : store.hasPendingWrite
    ? 'Unsynced changes waiting to push to GitHub (Click to sync)'
    : store.lastSyncedAt
    ? `Last synced: ${new Date(store.lastSyncedAt).toLocaleString()} (Click to refresh)`
    : 'Click to sync with GitHub';

  return `
    <button type="button" id="${id}" class="sync-pill ${st}" title="${escapeHtml(title)}">
      ${icon}
      <span>${label}</span>
    </button>
  `;
}

const NAV_ITEMS = [
  { id: 'home', label: 'Purchases', shortLabel: 'Home', icon: 'shopping_bag_outlined' },
  { id: 'calendar', label: 'Monthly Calendar', shortLabel: 'Calendar', icon: 'calendar_month' },
  { id: 'templates', label: 'Master Templates', shortLabel: 'Templates', icon: 'copy_outlined' },
  { id: 'charts', label: 'Charts & Analytics', shortLabel: 'Charts', icon: 'bar_chart' },
  { id: 'backup', label: 'Backup & Sync', shortLabel: 'Backup', icon: 'import_export' },
  { id: 'categories', label: 'Categories', shortLabel: 'Categories', icon: 'category_outlined' },
  { id: 'guide', label: 'User Guide', shortLabel: 'Guide', icon: 'menu_book' },
];

export function renderAppShell({
  activeRoute,
  title,
  showBack = false,
  backBtnId = 'shell-back-btn',
  headerActionsHtml = '',
  bodyHtml = '',
  fabHtml = '',
  hideBottomNav = false,
}) {
  const themeLabel =
    store.themeMode === 'dark'
      ? 'Dark Theme'
      : store.themeMode === 'light'
      ? 'Light Theme'
      : 'Auto Theme';

  const repoText = store.auth ? `${store.auth.owner}/${store.auth.repo}` : '';
  const mobileNavItems = NAV_ITEMS.slice(0, 5);

  return `
    <div class="app-layout">
      <!-- Desktop Sidebar -->
      <aside class="app-sidebar" aria-label="Primary Navigation">
        <div class="sidebar-brand">
          <img src="./icons/Icon-192.png" alt="" class="sidebar-logo" />
          <div style="min-width:0;">
            <div class="sidebar-brand-name">${escapeHtml(APP_CONSTANTS.appName)}</div>
            <div class="sidebar-brand-sub">v${escapeHtml(APP_CONSTANTS.appVersion)}</div>
          </div>
        </div>

        <nav class="sidebar-nav">
          ${NAV_ITEMS.map((item) => `
            <button
              type="button"
              class="sidebar-link shell-nav-btn ${activeRoute === item.id ? 'active' : ''}"
              data-route="${item.id}"
            >
              ${iconSvg(item.icon, 19)}
              <span>${escapeHtml(item.label)}</span>
            </button>
          `).join('')}
        </nav>

        <div class="sidebar-footer">
          <a
            href="${escapeHtml(APP_CONSTANTS.androidApkUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            class="sidebar-link"
            style="text-decoration:none;"
          >
            ${iconSvg('download', 18)}
            <span>Install Android App</span>
          </a>
          <button type="button" id="sidebar-currency-btn" class="sidebar-link">
            ${iconSvg('currency_exchange', 18)}
            <span>Currency (${escapeHtml(getCurrencySymbol())})</span>
          </button>
          <button type="button" id="sidebar-theme-btn" class="sidebar-link">
            ${iconSvg('dark_mode', 18)}
            <span>${themeLabel}</span>
          </button>
          ${repoText ? `
            <div class="sidebar-repo-pill" title="${escapeHtml(repoText)}">
              ${iconSvg('lock', 14)}
              <span class="sidebar-repo-text">${escapeHtml(repoText)}</span>
            </div>
          ` : ''}
          <button type="button" id="sidebar-logout-btn" class="sidebar-link" style="color:var(--md-error);">
            ${iconSvg('logout', 18)}
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <!-- Main Column -->
      <div class="app-main-column">
        <header class="app-bar">
          <div class="app-bar-inner">
            ${showBack
              ? `<button type="button" id="${backBtnId}" class="icon-btn shell-back-trigger" title="Back" aria-label="Go back">${iconSvg('arrow_back', 22)}</button>`
              : `<img src="./icons/Icon-192.png" alt="" class="app-bar-brand-mini" />`
            }
            <h1 class="app-bar-title">${escapeHtml(title)}</h1>

            <div class="app-bar-actions">
              ${renderSyncPillHtml('shell-sync-pill')}
              ${headerActionsHtml}
            </div>
          </div>
        </header>

        <main class="main-content">
          ${bodyHtml}
        </main>

        ${fabHtml}

        ${!hideBottomNav ? `
          <nav class="bottom-nav" aria-label="Bottom Navigation">
            ${mobileNavItems.map((item) => `
              <button
                type="button"
                class="bottom-nav-btn shell-nav-btn ${activeRoute === item.id ? 'active' : ''}"
                data-route="${item.id}"
              >
                <span class="nav-pill-ind">${iconSvg(item.icon, 20)}</span>
                <span>${escapeHtml(item.shortLabel)}</span>
              </button>
            `).join('')}
          </nav>
        ` : ''}
      </div>
    </div>
  `;
}

export function bindAppShellEvents(container, { navigate }) {
  container.querySelectorAll('.shell-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  container.querySelector('.shell-back-trigger')?.addEventListener('click', () => navigate('home'));

  container.querySelector('#shell-sync-pill')?.addEventListener('click', async () => {
    if (store.hasPendingWrite || store.syncStatus === 'error') {
      await store.flushToGitHub();
    } else {
      const ok = await store.pullFromGitHub();
      if (ok) showToast('Synced with GitHub repository.');
    }
  });

  container.querySelector('#sidebar-currency-btn')?.addEventListener('click', () => {
    openCurrencySettingsDialog();
  });

  container.querySelector('#sidebar-theme-btn')?.addEventListener('click', () => {
    const next =
      store.themeMode === 'system'
        ? 'light'
        : store.themeMode === 'light'
        ? 'dark'
        : 'system';
    store.setThemeMode(next);
  });

  container.querySelector('#sidebar-logout-btn')?.addEventListener('click', async () => {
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
  });
}

export function renderDashboardSkeletonHtml() {
  return `
    <div style="padding:16px; display:flex; flex-direction:column; gap:14px;">
      <div class="skeleton" style="height:176px; border-radius:22px;"></div>
      <div style="display:flex; gap:8px; overflow:hidden;">
        <div class="skeleton" style="height:36px; width:72px; border-radius:999px;"></div>
        <div class="skeleton" style="height:36px; width:124px; border-radius:999px;"></div>
        <div class="skeleton" style="height:36px; width:110px; border-radius:999px;"></div>
      </div>
      <div class="skeleton" style="height:76px; border-radius:16px;"></div>
      <div class="skeleton" style="height:76px; border-radius:16px;"></div>
      <div class="skeleton" style="height:76px; border-radius:16px;"></div>
    </div>
  `;
}
