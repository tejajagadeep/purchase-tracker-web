import { APP_CONSTANTS } from '../constants.js';
import { getCurrencySymbol } from '../formatters.js';
import { escapeHtml, iconSvg } from './icons.js';

export function renderGuideView(container, { navigate }) {
  const symbol = getCurrencySymbol();

  const sections = [
    {
      icon: 'folder_special',
      color: '#1e88e5',
      title: '1. Groups & Sub-Groups (Months / Trips)',
      description:
        'Organize your purchases by main trips or events and break them down into monthly or categorical sub-groups.',
      steps: [
        {
          title: 'Create Main Groups',
          detail:
            'Tap "Switch Group" in the top menu or top bar to create new groups (e.g. "Bike Touring", "Home Expenses"). You can set a target budget and an optional description.',
        },
        {
          title: 'Add Sub-Groups / Months',
          detail:
            'Tap "+ Add Sub-Group / Month" on the dashboard to create sub-groups (e.g. "October 2026", "Camping Gear").',
        },
        {
          title: 'Pin & Complete Toggles',
          detail:
            'Tap the pin icon on any group or sub-group card to pin it to the top. Tap the edit or delete button on sub-group cards to manage them.',
        },
        {
          title: 'Sub-Group Card Metrics',
          detail:
            'Sub-group cards display Target Budget, Spent, Remaining, and Saved metrics along with a bought items counter.',
        },
      ],
    },
    {
      icon: 'shopping_cart',
      color: '#2e7d32',
      title: '2. Adding & Editing Purchases',
      description:
        'Plan item quantities and prices, and record unit-by-unit purchases with custom dates and actual prices paid.',
      steps: [
        {
          title: 'Add New Purchase (+)',
          detail: `Tap the "+ Add Purchase" button. Enter Item Name, Planned Quantity, and Planned Price (${symbol}). When quantity > 1, the input label automatically displays the calculated total amount (e.g., Planned Price (${symbol}) * (${symbol}600)).`,
        },
        {
          title: 'Duplicate Name Protection',
          detail:
            'You cannot add, rename, or move an item to a name that already exists in the same Group or Sub-Group list. Same item names are allowed in different sub-groups!',
        },
        {
          title: 'Multi-Quantity Unit Purchases',
          detail: `When quantity > 1 (e.g., 30 Coffee), check off individual units as you buy them. You can enter specific actual prices (${symbol}) for each bought unit.`,
        },
        {
          title: 'Quick +1 Unit Bought Button',
          detail:
            'Tap the blue "+" button on any dashboard item tile to record 1 unit as bought today with a single tap!',
        },
        {
          title: 'Selection & Date Preservation',
          detail:
            'Unselecting a checked item keeps all your recorded purchase dates and custom unit prices safely in memory so re-selecting restores them instantly.',
        },
        {
          title: 'Auto-Check Completion Rules',
          detail:
            'Single-quantity items auto-check when "Mark as Purchased" is ON. Multi-quantity items auto-check on save ONLY when ALL quantity units are checked/bought.',
        },
      ],
    },
    {
      icon: 'account_balance_wallet',
      color: '#7b1fa2',
      title: '3. Budgets, Spent & Savings Metrics',
      description:
        'Monitor total planned costs, actual spending, remaining budget, and exact money saved.',
      steps: [
        {
          title: 'Dashboard Summary Card & Group Overview',
          detail: `Shows Total Group Budget, Items Planned, Actual Spent, Remaining Budget, and Total Saved (${symbol}). Tap the Group Title (with info icon) to open a full Read-Only Financial Summary overview.`,
        },
        {
          title: 'Items Planned Remaining Metric',
          detail: `In the Read-Only Financial Summary, "Items Planned Remaining" calculates the exact remaining planned cost (${symbol}) needed to purchase all unbought / pending items.`,
        },
        {
          title: 'Unplanned & Over-Spent Tracking',
          detail: `Unplanned Spent tracks impulse purchases where planned cost was ${symbol}0. Over Spent Amount tracks spending above planned prices.`,
        },
        {
          title: 'Saved Amount Rule',
          detail: `Saved Amount (${symbol}) is calculated ONLY when the item card checkmark is CHECKED (isPurchased = true).`,
        },
        {
          title: 'Currency Settings',
          detail: `Go to Menu > Currency Settings to change your currency symbol anytime (${symbol}, $, €, £, ¥, AED, etc.).`,
        },
      ],
    },
    {
      icon: 'calendar_month',
      color: '#ef6c00',
      title: '4. Monthly Expense Calendar',
      description: 'View your daily purchase totals on an interactive monthly calendar.',
      steps: [
        {
          title: 'Open Calendar View',
          detail:
            'Tap the Calendar icon in the top app bar or top menu to open the Monthly Expense Calendar.',
        },
        {
          title: 'Daily Spending Breakdown',
          detail:
            'Days with purchases display the exact amount spent in green using your selected currency symbol. Tap any date on the grid to inspect itemized purchases bought on that day.',
        },
        {
          title: 'Read-Only Calendar Item Overview',
          detail:
            'Tap any expense item in the calendar day list to open its Read-Only Item Overview sheet.',
        },
      ],
    },
    {
      icon: 'copy_outlined',
      color: '#00796b',
      title: '5. Reusable Master Templates',
      description:
        'Create master item catalogs and copy them into any active group or month in one tap.',
      steps: [
        {
          title: 'Manage Master Templates',
          detail:
            'Go to Menu > Manage Master Templates to create master template presets (e.g., "Camping Trip Checklist", "Monthly Grocery List").',
        },
        {
          title: 'Copy Items from Template',
          detail:
            'Tap "Copy Items from Template" in the top menu or on the sub-group bar. Duplicate item names are automatically skipped!',
        },
      ],
    },
    {
      icon: 'import_export',
      color: '#3949ab',
      title: '6. GitHub Sync, Backup & Restore',
      description: '100% private GitHub repository sync with JSON & CSV fallback export/import.',
      steps: [
        {
          title: 'Automatic Private Repo Sync',
          detail:
            'Every change automatically syncs to purchases.json in your private GitHub repository with conflict protection and instant local caching.',
        },
        {
          title: 'Export JSON / CSV Backup',
          detail:
            'Go to Menu > Backup & Restore Data to download a JSON backup (compatible with the Android app) or CSV spreadsheet.',
        },
        {
          title: 'Merge or Replace Data',
          detail:
            'Choose Merge Data to combine new groups/items without overwriting existing data, or Replace Data to restore a complete snapshot.',
        },
      ],
    },
  ];

  container.innerHTML = `
    <div class="app-shell">
      <header class="app-bar">
        <div class="app-bar-inner">
          <button type="button" id="guide-back-btn" class="icon-btn" title="Back">${iconSvg('arrow_back', 22)}</button>
          <h1 class="app-bar-title">User Guide &amp; Feature Help</h1>
        </div>
      </header>

      <main class="main-content">
        <div class="page-padding">
          <div class="card" style="background:var(--md-primary-container); color:var(--md-on-primary-container); padding:16px; display:flex; align-items:center; gap:12px; margin-bottom:20px;">
            <div class="avatar lg" style="background:var(--md-primary); color:var(--md-on-primary);">
              ${iconSvg('menu_book', 24)}
            </div>
            <div>
              <div style="font-size:16px; font-weight:700;">Welcome to Purchase Tracker!</div>
              <div style="font-size:12px; opacity:0.88; margin-top:2px;">
                Learn how to plan budgets, track partial purchases, manage templates, and sync privately with GitHub.
              </div>
            </div>
          </div>

          ${sections.map((sec) => `
            <details class="card guide-card">
              <summary class="guide-summary">
                <div class="avatar" style="background:${sec.color}22; color:${sec.color};">
                  ${iconSvg(sec.icon, 20)}
                </div>
                <div style="flex:1; min-width:0;">
                  <div style="font-weight:700; font-size:14px;">${escapeHtml(sec.title)}</div>
                  <div class="muted" style="font-size:11px;">${escapeHtml(sec.description)}</div>
                </div>
              </summary>
              <div class="guide-body">
                ${sec.steps.map((s) => `
                  <div class="guide-step">
                    <span style="color:${sec.color}; flex-shrink:0; margin-top:1px;">${iconSvg('arrow_right', 18)}</span>
                    <div>
                      <div style="font-weight:700; font-size:13px;">${escapeHtml(s.title)}</div>
                      <div style="font-size:12px; color:var(--md-on-surface-variant); margin-top:2px; line-height:1.4;">${escapeHtml(s.detail)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </details>
          `).join('')}

          <div style="text-align:center; margin-top:28px;" class="muted">
            <div style="font-weight:700; font-size:12px;">${escapeHtml(APP_CONSTANTS.versionDisplay)}</div>
            <div style="font-size:11px; margin-top:4px;">100% Private GitHub-Backed PWA</div>
          </div>
        </div>
      </main>
    </div>
  `;

  container.querySelector('#guide-back-btn').addEventListener('click', () => navigate('home'));
}
