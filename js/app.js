import { store } from './store.js';
import { renderBackupView } from './ui/backupView.js';
import { renderCalendarView } from './ui/calendarView.js';
import { renderCategoriesView } from './ui/categoriesView.js';
import { renderGuideView } from './ui/guideView.js';
import { renderHomeView } from './ui/homeView.js';
import { renderLoginView } from './ui/loginView.js';
import { showToast } from './ui/modals.js';
import { renderTemplatesView } from './ui/templatesView.js';

const rootEl = document.getElementById('app');
let currentRoute = 'home';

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

  switch (currentRoute) {
    case 'calendar':
      renderCalendarView(rootEl, { navigate });
      break;
    case 'templates':
      renderTemplatesView(rootEl, { navigate });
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
  // Avoid clobbering active text inputs inside non-home views unless auth changed
  if (!store.auth || currentRoute === 'home') {
    renderCurrentView();
  } else {
    applyTheme();
  }
});

// Bootstrap
function bootstrap() {
  applyTheme();
  const savedAuth = store.loadSavedAuth();
  if (savedAuth) {
    // Instant initial load from localStorage cache
    store.loadFromCache();
    renderCurrentView();
    // Background sync with GitHub
    store.pullFromGitHub({ silent: true });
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
