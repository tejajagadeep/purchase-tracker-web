import { store } from '../store.js';
import { escapeHtml, iconSvg } from './icons.js';
import { openModal, showConfirmDialog, showToast } from './modals.js';

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function renderBackupView(container, { navigate }) {
  let pendingMerge = false;

  function openPasteJsonDialog() {
    const { backdrop, close } = openModal(
      `
      <div class="dialog-box" style="max-width:520px;" role="dialog" aria-modal="true">
        <div class="dialog-header">Paste Backup JSON</div>
        <div class="dialog-content">
          <div class="form-field">
            <div class="input-wrap" style="padding:8px 10px;">
              <textarea id="pj-text" class="input-el" rows="7" placeholder="Paste backup JSON string here..."></textarea>
            </div>
          </div>
          <label style="display:flex; align-items:center; gap:10px; cursor:pointer; padding:4px 0;">
            <input id="pj-merge" type="checkbox" class="item-checkbox" />
            <div>
              <div style="font-weight:600;">Merge with current data</div>
              <div class="muted" style="font-size:12px;">Check to keep existing purchases</div>
            </div>
          </label>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-text" id="pj-cancel">Cancel</button>
          <button type="button" class="btn btn-filled" id="pj-restore">Restore</button>
        </div>
      </div>
      `,
      { centered: true, sheetResponsive: false }
    );

    backdrop.querySelector('#pj-cancel').addEventListener('click', close);
    backdrop.querySelector('#pj-restore').addEventListener('click', async () => {
      const text = backdrop.querySelector('#pj-text').value.trim();
      const merge = backdrop.querySelector('#pj-merge').checked;
      if (!text) return;

      if (!merge) {
        const ok = await showConfirmDialog({
          title: 'Replace All App Data?',
          message:
            'Warning: Restoring backup data in Replace mode will overwrite and replace all your current groups, sub-groups, purchases, and custom categories.\n\nIt is strongly recommended to save a backup of your current data before proceeding.',
          confirmLabel: 'Replace All Data',
          danger: true,
        });
        if (!ok) return;
      }

      const success = store.restoreFromRawJson(text, { merge });
      close();
      if (success) {
        showToast(merge ? 'Data merged successfully!' : 'Data restored successfully!');
      } else {
        showToast('Invalid JSON format.');
      }
    });
  }

  function paint() {
    const syncInfo = store.auth
      ? `${store.auth.owner}/${store.auth.repo} (purchases.json)`
      : 'Not connected';

    container.innerHTML = `
      <div class="app-shell">
        <header class="app-bar">
          <div class="app-bar-inner">
            <button type="button" id="bk-back-btn" class="icon-btn" title="Back">${iconSvg('arrow_back', 22)}</button>
            <h1 class="app-bar-title">Backup &amp; Restore</h1>
          </div>
        </header>

        <main class="main-content">
          <div class="page-padding" style="display:flex; flex-direction:column; gap:16px;">
            <!-- GitHub Sync Card -->
            <div class="card" style="padding:16px;">
              <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
                <div class="avatar">${iconSvg('sync', 20)}</div>
                <div>
                  <div style="font-size:16px; font-weight:700;">GitHub Cloud Sync</div>
                  <div class="muted" style="font-size:12px;">${escapeHtml(syncInfo)}</div>
                </div>
              </div>
              <div class="muted" style="font-size:13px; margin-bottom:14px;">
                Status: <strong>${escapeHtml(store.syncStatus.toUpperCase())}</strong>
                ${store.lastSyncedAt ? ` &bull; Last synced ${escapeHtml(new Date(store.lastSyncedAt).toLocaleString())}` : ''}
                ${store.syncError ? `<div style="color:var(--md-error); margin-top:4px;">${escapeHtml(store.syncError)}</div>` : ''}
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" id="bk-gh-pull" class="btn btn-outlined" style="flex:1;">
                  ${iconSvg('download', 18)} Pull Latest from GitHub
                </button>
                <button type="button" id="bk-gh-push" class="btn btn-filled" style="flex:1;">
                  ${iconSvg('upload', 18)} Force Push to GitHub
                </button>
              </div>
            </div>

            <!-- Export Section Card -->
            <div class="card" style="padding:16px;">
              <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
                <div class="avatar">${iconSvg('upload', 20)}</div>
                <div style="font-size:16px; font-weight:700;">Export Data (Local Fallback)</div>
              </div>
              <p class="muted" style="margin:0 0 14px;">
                Export all your purchases, groups, and categories as a JSON backup file (100% compatible with the Android app), export as CSV spreadsheet, or copy JSON to clipboard.
              </p>
              <button type="button" id="bk-download-json" class="btn btn-filled btn-block" style="margin-bottom:8px;">
                ${iconSvg('download', 18)} Download JSON Backup
              </button>
              <div style="display:flex; gap:8px;">
                <button type="button" id="bk-download-csv" class="btn btn-outlined" style="flex:1;">
                  ${iconSvg('description', 18)} Export CSV
                </button>
                <button type="button" id="bk-copy-json" class="icon-btn outlined" title="Copy JSON Text">
                  ${iconSvg('copy_outlined', 18)}
                </button>
              </div>
            </div>

            <!-- Import Section Card -->
            <div class="card" style="padding:16px;">
              <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
                <div class="avatar" style="background:var(--md-secondary-container); color:var(--md-on-secondary-container);">
                  ${iconSvg('download', 20)}
                </div>
                <div style="font-size:16px; font-weight:700;">Import &amp; Restore Data</div>
              </div>
              <p class="muted" style="margin:0 0 14px;">
                Select a previously saved JSON or CSV file from your device to restore your purchases, groups, and categories anytime.
              </p>

              <input id="bk-file-input" type="file" accept=".json,.csv,application/json,text/csv" style="display:none;" />

              <button type="button" id="bk-import-replace" class="btn btn-tonal btn-block" style="margin-bottom:8px;">
                ${iconSvg('restart_alt', 18)} Import File (Replace Data)
              </button>
              <button type="button" id="bk-import-merge" class="btn btn-outlined btn-block" style="margin-bottom:8px;">
                ${iconSvg('merge', 18)} Import File (Merge Data)
              </button>
              <div style="text-align:center;">
                <button type="button" id="bk-paste-json" class="btn btn-text">
                  ${iconSvg('paste', 18)} Paste JSON Text Directly
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    `;

    container.querySelector('#bk-back-btn').addEventListener('click', () => navigate('home'));

    container.querySelector('#bk-gh-pull').addEventListener('click', async () => {
      const ok = await store.pullFromGitHub();
      showToast(ok ? 'Pulled latest purchases.json from GitHub!' : store.syncError || 'Sync failed.');
      paint();
    });

    container.querySelector('#bk-gh-push').addEventListener('click', async () => {
      store.hasPendingWrite = true;
      const ok = await store.flushToGitHub();
      showToast(ok ? 'Pushed data to GitHub successfully!' : store.syncError || 'Push failed.');
      paint();
    });

    container.querySelector('#bk-download-json').addEventListener('click', () => {
      const jsonStr = store.createBackupJsonString();
      triggerDownload(`Purchase_Tracker_Backup_${Date.now()}.json`, jsonStr, 'application/json');
      showToast('JSON backup downloaded!');
    });

    container.querySelector('#bk-download-csv').addEventListener('click', () => {
      const csvStr = store.createCsvString();
      triggerDownload(`Purchase_Tracker_Export_${Date.now()}.csv`, csvStr, 'text/csv;charset=utf-8');
      showToast('CSV export downloaded!');
    });

    container.querySelector('#bk-copy-json').addEventListener('click', async () => {
      const jsonStr = store.createBackupJsonString();
      try {
        await navigator.clipboard.writeText(jsonStr);
        showToast('Backup JSON copied to clipboard!');
      } catch {
        showToast('Clipboard permission denied.');
      }
    });

    const fileInput = container.querySelector('#bk-file-input');

    container.querySelector('#bk-import-replace').addEventListener('click', async () => {
      const ok = await showConfirmDialog({
        title: 'Replace All App Data?',
        message:
          'Warning: Restoring backup data in Replace mode will overwrite and replace all your current groups, sub-groups, purchases, and custom categories.\n\nIt is strongly recommended to save a backup of your current data before proceeding.',
        confirmLabel: 'Replace All Data',
        danger: true,
      });
      if (!ok) return;
      pendingMerge = false;
      fileInput.value = '';
      fileInput.click();
    });

    container.querySelector('#bk-import-merge').addEventListener('click', () => {
      pendingMerge = true;
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      let success = false;
      if (file.name.toLowerCase().endsWith('.csv')) {
        success = store.importFromCsv(text, { merge: pendingMerge });
      } else {
        success = store.restoreFromRawJson(text, { merge: pendingMerge });
      }
      if (success) {
        showToast(pendingMerge ? 'Data merged successfully!' : 'Data restored successfully!');
      } else {
        showToast('Failed to import backup file. Check file format.');
      }
    });

    container.querySelector('#bk-paste-json').addEventListener('click', openPasteJsonDialog);
  }

  paint();
}
