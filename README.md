# Purchase Tracker Web

**Purchase Tracker Web** is the live, installable Progressive Web App (PWA) companion to the Purchase Tracker Android application, built with modular vanilla HTML, CSS, and ES6 JavaScript. It stores and syncs all real user purchase data directly in your **private GitHub repository** (`purchases.json`) using a Fine-Grained Personal Access Token (PAT) — requiring zero backend servers.

Live Application: `https://tejajagadeep.github.io/purchase-tracker-web/`
Install Android App: [app-release.apk - Google Drive](https://drive.google.com/file/d/1ePtXW73okVzHBTizT9K6YciOTg96i9MZ/view?usp=sharing)

---

## Features

- **Groups & Sub-Groups (Months / Trips)**: Organize purchases into groups and sub-groups with optional target budgets, descriptions, pin-to-top toggles, and move-group-to-subgroup support.
- **Planned vs. Actual Expenses**: Track planned budgets, actual amounts paid, remaining budget, unplanned spending, overspent amounts, and exact money saved.
- **Multi-Quantity Unit Tracking**: Record unit-by-unit purchase dates and per-unit actual prices, plus a quick `+1` button to log a unit bought today in one tap.
- **Read-Only Financial Summary**: Tap the group title on the summary card for a full 2-decimal breakdown (`Items Planned Remaining`, `Unplanned Spent`, `Over Spent Amount`, `Items Saved Amount`, and sub-group utilization).
- **Monthly Expense Calendar**: View daily spending totals on a monthly calendar and tap any item to inspect read-only purchase details.
- **Master Templates & Categories**: Manage reusable template presets, copy items into any group/sub-group (with duplicate skipping and Undo), and customize category names and icons.
- **GitHub Private Repo Sync**: Automatic sync to `purchases.json` via the GitHub Contents REST API (`githubStorage.js`), featuring UTF-8 safe Base64 encoding/decoding (for currency symbols like `₹`), last-synced-SHA tracking with persistent base-snapshot three-way merge conflict resolution (`merge.js`), `localStorage` instant caching, and clear sync status indicators (`Synced`, `Saving...`, `Syncing...`, `Sync Error`, `Offline`).
- **JSON & CSV Backup / Restore**: Export/import full JSON backups (100% schema-compatible with the Android Flutter app) or CSV spreadsheets in Replace or Merge mode.
- **Responsive PWA**: Installable on mobile home screens and desktop via `manifest.json` and `sw.js`, with Light, Dark, and System theme support.

---

## Setup & Authentication

Because this app runs 100% client-side on GitHub Pages, your data stays private in a separate **private** GitHub repository:

1. Create a **private** repository on GitHub (for example, `purchase-tracker-data`).
2. Create a **Fine-Grained Personal Access Token** in GitHub:
   - Go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - Under **Repository access**, choose **Only select repositories** and select your private data repository (`purchase-tracker-data`).
   - Under **Permissions → Repository permissions**, set **Contents** to **Read and write**.
3. Open **Purchase Tracker Web** and enter:
   - **GitHub Username**
   - **Private Data Repository Name** (default: `purchase-tracker-data`)
   - **GitHub Fine-Grained PAT**
4. On first login, if `purchases.json` does not yet exist in your private repository, the app initializes it automatically. Credentials and cached data remain in your browser's `localStorage` until you click **Logout**.

---

## Project Structure

```text
purchase-tracker-web/
├── index.html              # App entry point & PWA metadata
├── manifest.json           # Web app manifest for home-screen install
├── sw.js                   # Service worker for offline asset caching
├── favicon.png             # App favicon
├── icons/                  # 192x192 & 512x512 standard + maskable PWA icons
├── css/
│   └── styles.css          # Material 3 styles (light & dark themes)
└── js/
    ├── app.js              # Router, theme manager, bootstrap & SW registration
    ├── constants.js        # App metadata, default categories & currencies
    ├── formatters.js       # Indian currency grouping, decimal & date formatters
    ├── githubStorage.js    # GitHub Contents API client (UTF-8 Base64, SHA, 409 retry)
    ├── models.js           # PurchaseItem, PurchaseGroup & SubGroup schema models
    ├── store.js            # Reactive state, localStorage cache, sync queue, CSV/JSON I/O
    └── ui/
        ├── icons.js        # Inline Material SVG icons
        ├── loginView.js    # GitHub PAT login screen
        ├── homeView.js     # Dashboard, summary card, filters & lists
        ├── modals.js       # Purchase form, group selector, financial summary & dialogs
        ├── calendarView.js # Monthly expense calendar & read-only item overview
        ├── chartsView.js   # Year-to-date analytics, plots & flow diagrams
        ├── templatesView.js# Master templates manager
        ├── categoriesView.js# Categories & icon picker manager
        ├── backupView.js   # GitHub sync & local JSON/CSV backup/restore
        └── guideView.js    # Built-in user guide
```

---

## Deploying to GitHub Pages

1. Push this repository to GitHub (`tejajagadeep/purchase-tracker-web`).
2. In the GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. All asset references use relative (`./`) paths, so the app works immediately at `https://<username>.github.io/purchase-tracker-web/` with no build step.

---

## Local Testing

Run the automated unit tests using Node.js:

```bash
npm test
```

Serve the directory over any static HTTP server (required for ES modules and Service Workers):

```bash
npx serve .
# or
python -m http.server 4173
```

Then open `http://localhost:4173/` in your browser.

---

## Privacy & Terms

- [Privacy Policy](./PRIVACY.md) (`https://github.com/tejajagadeep/purchase-tracker-web/blob/main/PRIVACY.md`)
- [Terms of Service](./TERMS.md) (`https://github.com/tejajagadeep/purchase-tracker-web/blob/main/TERMS.md`)
