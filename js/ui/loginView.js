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
        <div class="login-card">
          <div class="login-brand">
            <img src="./icons/Icon-192.png" alt="Purchase Tracker" class="login-logo" />
            <div>
              <h1 style="margin:0; font-size:22px; font-weight:700;">${escapeHtml(APP_CONSTANTS.appName)}</h1>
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
              style="margin-top:8px; padding:12px 18px; font-size:15px;"
              ${isSubmitting ? 'disabled' : ''}
            >
              ${isSubmitting
                ? `${iconSvg('sync', 18, 'spin')} Connecting &amp; Verifying...`
                : `${iconSvg('lock', 18)} Connect Private Repository`}
            </button>
          </form>

          <details style="margin-top:18px; font-size:12px; color:var(--md-on-surface-variant);">
            <summary style="cursor:pointer; font-weight:600; color:var(--md-primary);">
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
            ${escapeHtml(APP_CONSTANTS.versionDisplay)} &bull; 100% Static &amp; Private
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
