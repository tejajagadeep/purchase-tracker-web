import { APP_CONSTANTS } from '../constants.js';
import { store } from '../store.js';
import { iconSvg, escapeHtml } from './icons.js';

export function renderLoginView(container, { onSuccess }) {
  const urlParams = new URLSearchParams(window.location.search);
  const prefillOwner = urlParams.get('owner') || '';
  const prefillRepo = urlParams.get('repo') || 'purchase-tracker-data';

  let showToken = false;
  let isSubmitting = false;
  let errorMsg = '';

  function render() {
    container.innerHTML = `
      <div class="login-page">
        <div class="login-shell">
          <!-- Desktop Introduction Column -->
          <div class="login-intro">
            <div style="display:inline-flex; align-items:center; gap:8px; width:fit-content; padding:5px 12px; border-radius:999px; background:var(--md-primary-container); color:var(--md-on-primary-container); font-size:12px; font-weight:700;">
              ${iconSvg('lock', 14)} 100% Private GitHub Storage
            </div>
            <h2 style="margin:0; font-size:32px; font-weight:800; letter-spacing:-0.6px; line-height:1.18;">
              Plan smarter.<br />Track every purchase.
            </h2>
            <p style="margin:0; font-size:15px; color:var(--md-on-surface-variant); max-width:420px;">
              Organize trips, monthly budgets, and multi-unit purchases with instant GitHub synchronization—zero servers, zero tracking.
            </p>

            <div class="login-feature-list">
              <div class="login-feature-item">
                <div class="avatar sm">${iconSvg('account_balance_wallet', 18)}</div>
                <div>
                  <div style="font-weight:700; font-size:13.5px;">Planned vs. Actual &amp; Savings</div>
                  <div class="muted" style="font-size:12px;">Track unit-by-unit prices, partial buys, and exact savings.</div>
                </div>
              </div>
              <div class="login-feature-item">
                <div class="avatar sm" style="background:var(--md-green-bg); color:var(--md-green-text);">${iconSvg('sync', 18)}</div>
                <div>
                  <div style="font-weight:700; font-size:13.5px;">Direct Private Repo Backup</div>
                  <div class="muted" style="font-size:12px;">All data lives in <code>purchases.json</code> inside your own private repo.</div>
                </div>
              </div>
              <div class="login-feature-item">
                <div class="avatar sm" style="background:var(--md-blue-bg); color:var(--md-blue-text);">${iconSvg('calendar_month', 18)}</div>
                <div>
                  <div style="font-weight:700; font-size:13.5px;">Calendar, Templates &amp; CSV/JSON</div>
                  <div class="muted" style="font-size:12px;">Monthly expense calendar, reusable checklists, and portable backups.</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Login Card -->
          <div class="login-card">
            <div class="login-brand">
              <img src="./icons/Icon-192.png" alt="Purchase Tracker" class="login-logo" />
              <div>
                <h1 style="margin:0; font-size:22px; font-weight:800; letter-spacing:-0.3px;">${escapeHtml(APP_CONSTANTS.appName)}</h1>
                <div class="muted" style="font-size:12px;">Private GitHub-Backed Expense &amp; Budget Tracker</div>
              </div>
            </div>

            ${errorMsg ? `
              <div class="alert-box error" role="alert">
                <span style="flex-shrink:0; margin-top:1px;">${iconSvg('warning_amber', 18)}</span>
                <span>${escapeHtml(errorMsg)}</span>
              </div>
            ` : ''}

            <form id="github-login-form" autocomplete="on">
              <div class="form-field">
                <label class="form-label" for="login-owner">GitHub Username *</label>
                <div class="input-wrap">
                  <span class="input-prefix">@</span>
                  <input
                    id="login-owner"
                    name="username"
                    type="text"
                    class="input-el"
                    placeholder="e.g. octocat"
                    value="${escapeHtml(prefillOwner)}"
                    required
                    autocomplete="username"
                  />
                </div>
              </div>

              <div class="form-field">
                <label class="form-label" for="login-repo">Private Data Repository Name *</label>
                <div class="input-wrap">
                  <span class="input-prefix">${iconSvg('folder_outlined', 18)}</span>
                  <input
                    id="login-repo"
                    name="repo"
                    type="text"
                    class="input-el"
                    placeholder="e.g. purchase-tracker-data"
                    value="${escapeHtml(prefillRepo)}"
                    required
                  />
                </div>
              </div>

              <div class="form-field">
                <label class="form-label" for="login-token">GitHub Fine-Grained PAT *</label>
                <div class="input-wrap">
                  <span class="input-prefix">${iconSvg('lock', 18)}</span>
                  <input
                    id="login-token"
                    name="password"
                    type="${showToken ? 'text' : 'password'}"
                    class="input-el"
                    placeholder="github_pat_..."
                    required
                    autocomplete="current-password"
                  />
                  <button
                    type="button"
                    id="toggle-token-btn"
                    class="icon-btn sm"
                    aria-label="${showToken ? 'Hide token' : 'Show token'}"
                  >
                    ${iconSvg(showToken ? 'visibility_off' : 'visibility', 18)}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                id="login-submit-btn"
                class="btn btn-filled btn-block"
                style="margin-top:8px; padding:12px 18px; font-size:14.5px;"
                ${isSubmitting ? 'disabled' : ''}
              >
                ${isSubmitting
                  ? `${iconSvg('sync', 18, 'spin')} Connecting &amp; Verifying...`
                  : `${iconSvg('lock', 18)} Connect Private Repository`}
              </button>
            </form>

            <details style="margin-top:18px; font-size:12px; color:var(--md-on-surface-variant);">
              <summary style="cursor:pointer; font-weight:700; color:var(--md-primary);">
                How to create a Fine-Grained Personal Access Token
              </summary>
              <ol style="padding-left:18px; margin:8px 0 0; line-height:1.55;">
                <li>Create a <strong>private</strong> repository on GitHub (e.g. <code>purchase-tracker-data</code>).</li>
                <li>Open GitHub <strong>Settings &rarr; Developer settings &rarr; Personal access tokens &rarr; Fine-grained tokens</strong>.</li>
                <li>Under <strong>Repository access</strong>, select <strong>Only select repositories</strong> and choose your private data repo.</li>
                <li>Under <strong>Permissions &rarr; Repository permissions</strong>, set <strong>Contents</strong> to <strong>Read and write</strong>.</li>
                <li>Generate the token and paste it above. Credentials stay strictly in your browser&apos;s <code>localStorage</code>.</li>
              </ol>
            </details>

            <div class="muted" style="text-align:center; margin-top:18px; font-size:11px;">
              <div>${escapeHtml(APP_CONSTANTS.versionDisplay)} &bull; 100% Static &amp; Private</div>
              <div style="margin-top:6px; display:flex; justify-content:center; gap:12px; flex-wrap:wrap;">
                <a href="${escapeHtml(APP_CONSTANTS.androidApkUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--md-primary); font-weight:600; text-decoration:none;">Install Android App (APK)</a>
                <span>&bull;</span>
                <a href="${escapeHtml(APP_CONSTANTS.privacyPolicyUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--md-primary); font-weight:600; text-decoration:none;">Privacy Policy</a>
                <span>&bull;</span>
                <a href="${escapeHtml(APP_CONSTANTS.termsOfServiceUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--md-primary); font-weight:600; text-decoration:none;">Terms of Service</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const ownerInput = container.querySelector('#login-owner');
    const repoInput = container.querySelector('#login-repo');
    const tokenInput = container.querySelector('#login-token');
    const toggleBtn = container.querySelector('#toggle-token-btn');
    const form = container.querySelector('#github-login-form');

    toggleBtn?.addEventListener('click', () => {
      const ownerVal = ownerInput.value;
      const repoVal = repoInput.value;
      const tokenVal = tokenInput.value;
      showToken = !showToken;
      render();
      container.querySelector('#login-owner').value = ownerVal;
      container.querySelector('#login-repo').value = repoVal;
      container.querySelector('#login-token').value = tokenVal;
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isSubmitting) return;
      const owner = ownerInput.value.trim();
      const repo = repoInput.value.trim();
      const token = tokenInput.value.trim();

      if (!owner || !repo || !token) {
        errorMsg = 'Please fill in GitHub Username, Private Repository Name, and PAT.';
        render();
        container.querySelector('#login-owner').value = owner;
        container.querySelector('#login-repo').value = repo;
        container.querySelector('#login-token').value = token;
        return;
      }

      isSubmitting = true;
      errorMsg = '';
      render();
      container.querySelector('#login-owner').value = owner;
      container.querySelector('#login-repo').value = repo;
      container.querySelector('#login-token').value = token;

      try {
        const res = await store.login({ owner, repo, token });
        onSuccess(res);
      } catch (err) {
        isSubmitting = false;
        errorMsg = err?.message || 'Unable to connect to GitHub repository.';
        render();
        container.querySelector('#login-owner').value = owner;
        container.querySelector('#login-repo').value = repo;
        container.querySelector('#login-token').value = token;
      }
    });
  }

  render();
}
