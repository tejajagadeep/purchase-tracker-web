import { store } from './store.js';
import { renderBackupView } from './ui/backupView.js';
import { renderCalendarView } from './ui/calendarView.js';
import { renderCategoriesView } from './ui/categoriesView.js';
import { renderChartsView } from './ui/chartsView.js';
import {
  bindAppShellEvents,
  renderAppShell,
  renderDashboardSkeletonHtml,
  renderSyncPillHtml,
} from './ui/components.js';
import { renderGuideView } from './ui/guideView.js';
import { renderHomeView } from './ui/homeView.js';
import { renderLoginView } from './ui/loginView.js';
import { showToast } from './ui/modals.js';
import { renderTemplatesView } from './ui/templatesView.js';

const rootEl = document.getElementById('app');
let currentRoute = 'home';
let isInitialSyncing = false;

function applyTheme() {
  const prefersDark =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved =
    store.themeMode === 'dark'
      ? 'dark'
      : store.themeMode === 'light'
      ? 'light'
      : prefersDark
      ? 'dark'
      : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
}

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
}

function navigate(route) {
  currentRoute = route;
  window.scrollTo(0, 0);
  renderCurrentView();
}

function renderCurrentView() {
  applyTheme();

  if (!store.auth) {
    renderLoginView(rootEl, {
      onSuccess: (res) => {
        currentRoute = 'home';
        renderCurrentView();
        if (res.initialized) {
          showToast('Initialized new purchases.json in your private repository!');
        } else {
          showToast('Connected and synced with GitHub!');
        }
      },
    });
    return;
  }

  if (isInitialSyncing && currentRoute === 'home') {
    rootEl.innerHTML = renderAppShell({
      activeRoute: 'home',
      title: 'Purchase Tracker',
      bodyHtml: renderDashboardSkeletonHtml(),
    });
    bindAppShellEvents(rootEl, { navigate });
    return;
  }

  switch (currentRoute) {
    case 'calendar':
      renderCalendarView(rootEl, { navigate });
      break;
    case 'templates':
      renderTemplatesView(rootEl, { navigate });
      break;
    case 'charts':
      renderChartsView(rootEl, { navigate });
      break;
    case 'categories':
      renderCategoriesView(rootEl, { navigate });
      break;
    case 'backup':
      renderBackupView(rootEl, { navigate });
      break;
    case 'guide':
      renderGuideView(rootEl, { navigate });
      break;
    case 'home':
    default:
      renderHomeView(rootEl, { navigate });
      break;
  }
}

store.subscribe(() => {
  if (!store.auth || currentRoute === 'home') {
    renderCurrentView();
  } else {
    applyTheme();
    // Keep header sync pill fresh across all sub-views without resetting inputs
    const pill = document.getElementById('shell-sync-pill');
    if (pill) {
      const temp = document.createElement('div');
      temp.innerHTML = renderSyncPillHtml('shell-sync-pill').trim();
      const freshPill = temp.firstElementChild;
      if (freshPill) {
        pill.className = freshPill.className;
        pill.title = freshPill.title;
        pill.innerHTML = freshPill.innerHTML;
      }
    }
  }
});

// Bootstrap
function bootstrap() {
  applyTheme();
  const savedAuth = store.loadSavedAuth();
  if (savedAuth) {
    const hasCache = store.loadFromCache();
    if (!hasCache) {
      isInitialSyncing = true;
    }
    renderCurrentView();
    const startupSync = store.hasPendingWrite
      ? store.pullFromGitHub({ silent: hasCache }).then((ok) =>
          ok && store.hasPendingWrite ? store.flushToGitHub() : ok
        )
      : store.pullFromGitHub({ silent: hasCache });
    startupSync.finally(() => {
      if (isInitialSyncing) {
        isInitialSyncing = false;
        renderCurrentView();
      }
    });
  } else {
    renderCurrentView();
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

bootstrap();
