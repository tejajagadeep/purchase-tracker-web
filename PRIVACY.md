# Privacy Policy — Purchase Tracker Web

**Last Updated:** December 4, 2026

**Purchase Tracker Web** is an open-source, 100% client-side Progressive Web App (PWA) for personal purchase, budget, and expense tracking. The developer does not operate any backend servers, databases, analytics pipelines, or ad networks.

---

## 1. Information Processed & Where It Is Stored

All data entered into Purchase Tracker Web stays under your direct control:

- **Purchase & Budget Records (`purchases.json`)**:
  Your groups, sub-groups, items, planned/actual prices, purchase dates, templates, and categories are stored exclusively in the **private GitHub repository** you specify on login (for example, `purchase-tracker-data`) via the GitHub Contents REST API (`https://api.github.com`). The developer cannot view, access, or recover your repository contents.
- **GitHub Credentials (Fine-Grained PAT)**:
  Your GitHub username, private repository name, and Fine-Grained Personal Access Token (PAT) are stored only in your browser's `localStorage` (`pt_github_auth_v1`) so the app can authenticate API requests directly from your browser to GitHub. Your token is never sent to any server other than `api.github.com`.
- **Local Cache & App Preferences (`localStorage` & Service Worker)**:
  For offline support and instant startup, the app stores local copies of your data and UI preferences in `localStorage` (`pt_cached_data_v1`, `pt_active_group_id_v1`, `pt_last_synced_at_v1`, `app_currency_symbol_v1`, `custom_category_icons_v1`, and `pt_theme_mode_v1`) and caches static HTML/CSS/JS/icon files via the browser Service Worker (`sw.js`).

## 2. Cookies, Telemetry & Tracking

- **Zero Tracking**: Purchase Tracker Web uses **no** cookies, third-party analytics, telemetry beacons, fingerprinting, or advertising SDKs.

## 3. Third-Party Services

- **GitHub Pages & GitHub REST API**:
  Static application files are served from GitHub Pages (`https://tejajagadeep.github.io/purchase-tracker-web/`), and cloud sync requests go directly over HTTPS to GitHub (`https://api.github.com`). GitHub's handling of network requests and repository storage is governed by the [GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

## 4. Data Export, Retention & Deletion

- **Export Anytime**: Download a complete copy of your records as JSON or CSV from **Backup & Sync**.
- **Delete Local Data**: Click **Logout** inside the app (or clear site data in your browser settings) to remove your PAT and cached data from `localStorage`.
- **Revoke & Delete Cloud Data**: Revoke your Fine-Grained PAT in **GitHub Settings → Developer settings → Personal access tokens** and delete `purchases.json` or your private data repository at any time.

## 5. Contact

For questions or privacy concerns regarding this repository, please open an issue at:
https://github.com/tejajagadeep/purchase-tracker-web/issues
