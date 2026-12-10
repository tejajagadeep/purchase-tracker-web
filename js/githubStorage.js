/**
 * GitHub Private Repository JSON Storage Service
 * Reads and writes purchases.json via GitHub Contents REST API.
 * - UTF-8 safe Base64 encoding/decoding (supports currency symbols like ₹)
 * - Always fetches latest SHA before PUT
 * - Automatic retry on 409 Conflict
 */

import { stringifyDartCompatibleJson } from './models.js';

const GITHUB_API_BASE = 'https://api.github.com';
const FILE_PATH = 'purchases.json';
const MAX_CONFLICT_RETRIES = 3;

export function encodeUtf8Base64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

export function decodeUtf8Base64(base64Str) {
  const clean = (base64Str || '').replace(/\s/g, '');
  if (!clean) return '';
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function buildHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
}

function contentsUrl(owner, repo) {
  const safeOwner = encodeURIComponent(owner.trim());
  const safeRepo = encodeURIComponent(repo.trim());
  return `${GITHUB_API_BASE}/repos/${safeOwner}/${safeRepo}/contents/${FILE_PATH}`;
}

function repoUrl(owner, repo) {
  const safeOwner = encodeURIComponent(owner.trim());
  const safeRepo = encodeURIComponent(repo.trim());
  return `${GITHUB_API_BASE}/repos/${safeOwner}/${safeRepo}`;
}

export class GitHubStorageError extends Error {
  constructor(message, status = 0, code = 'GITHUB_ERROR') {
    super(message);
    this.name = 'GitHubStorageError';
    this.status = status;
    this.code = code;
  }
}

async function parseErrorMessage(response) {
  try {
    const data = await response.json();
    return data?.message || response.statusText || `HTTP ${response.status}`;
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }
}

/**
 * Fetches purchases.json metadata and decoded content from GitHub.
 * Returns { exists: boolean, sha: string|null, content: string|null, parsed: any|null }
 */
export async function fetchPurchasesFile({ owner, repo, token }) {
  const url = `${contentsUrl(owner, repo)}?_t=${Date.now()}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: buildHeaders(token),
      cache: 'no-store',
    });
  } catch (err) {
    throw new GitHubStorageError(
      'Network error while connecting to GitHub. Please check your connection.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (response.status === 401) {
    throw new GitHubStorageError(
      'Invalid or expired GitHub Personal Access Token (401).',
      401,
      'UNAUTHORIZED'
    );
  }

  if (response.status === 403) {
    const msg = await parseErrorMessage(response);
    throw new GitHubStorageError(
      `Access denied (403): ${msg}. Ensure your Fine-Grained PAT has "Contents: Read and write" access to ${owner}/${repo}.`,
      403,
      'FORBIDDEN'
    );
  }

  if (response.status === 404) {
    return { exists: false, sha: null, content: null, parsed: null };
  }

  if (!response.ok) {
    const msg = await parseErrorMessage(response);
    throw new GitHubStorageError(`GitHub API error (${response.status}): ${msg}`, response.status);
  }

  const fileMeta = await response.json();
  if (!fileMeta || Array.isArray(fileMeta)) {
    throw new GitHubStorageError(
      'Unexpected repository path response for purchases.json.',
      200,
      'INVALID_FILE_META'
    );
  }
  let rawText = '';

  if (typeof fileMeta.content === 'string' && fileMeta.content.length > 0) {
    rawText = decodeUtf8Base64(fileMeta.content);
  } else if (fileMeta.sha) {
    // Fallback for files > 1MB using Git Blobs API
    const blobResp = await fetch(
      `${repoUrl(owner, repo)}/git/blobs/${fileMeta.sha}`,
      {
        method: 'GET',
        headers: buildHeaders(token, { Accept: 'application/vnd.github.raw+json' }),
        cache: 'no-store',
      }
    );
    if (!blobResp.ok) {
      throw new GitHubStorageError(`Failed to fetch large file blob (${blobResp.status})`, blobResp.status);
    }
    rawText = await blobResp.text();
  }

  let parsed = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new GitHubStorageError(
        'purchases.json in the repository contains invalid JSON.',
        200,
        'INVALID_JSON'
      );
    }
  }

  return {
    exists: true,
    sha: fileMeta.sha || null,
    content: rawText,
    parsed,
  };
}

/**
 * Verifies that the repository exists and the token can access it.
 */
async function verifyRepositoryExists({ owner, repo, token }) {
  let response;
  try {
    response = await fetch(repoUrl(owner, repo), {
      method: 'GET',
      headers: buildHeaders(token),
      cache: 'no-store',
    });
  } catch {
    throw new GitHubStorageError(
      'Network error while verifying GitHub repository.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (response.status === 401) {
    throw new GitHubStorageError('Invalid or expired GitHub Personal Access Token (401).', 401, 'UNAUTHORIZED');
  }
  if (response.status === 403) {
    throw new GitHubStorageError('Access denied (403). Check Fine-Grained PAT repository permissions.', 403, 'FORBIDDEN');
  }
  if (response.status === 404) {
    throw new GitHubStorageError(
      `Repository "${owner}/${repo}" was not found or your token lacks permission to view it.`,
      404,
      'REPO_NOT_FOUND'
    );
  }
  if (!response.ok) {
    const msg = await parseErrorMessage(response);
    throw new GitHubStorageError(`Unable to verify repository (${response.status}): ${msg}`, response.status);
  }
  return await response.json();
}

/**
 * Writes JSON string or object to purchases.json on GitHub.
 * Uses expectedSha directly for PUT and resolves 409/422 conflicts via onConflict merge callback.
 */
export async function savePurchasesFile(
  { owner, repo, token },
  jsonData,
  commitMessage = 'Update purchases.json from Purchase Tracker Web',
  { expectedSha = null, onConflict = null, retryDelayMs = 250 } = {}
) {
  let currentPayload = jsonData;
  let currentSha = expectedSha || null;
  let lastError = null;

  for (let attempt = 0; attempt <= MAX_CONFLICT_RETRIES; attempt++) {
    const jsonString =
      typeof currentPayload === 'string'
        ? currentPayload
        : stringifyDartCompatibleJson(currentPayload);
    const encodedContent = encodeUtf8Base64(jsonString);

    const body = {
      message: commitMessage,
      content: encodedContent,
    };
    if (currentSha) {
      body.sha = currentSha;
    }

    let putResp;
    try {
      putResp = await fetch(contentsUrl(owner, repo), {
        method: 'PUT',
        headers: buildHeaders(token, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(body),
      });
    } catch {
      throw new GitHubStorageError(
        'Network error while saving purchases.json to GitHub.',
        0,
        'NETWORK_ERROR'
      );
    }

    if (putResp.ok) {
      const result = await putResp.json();
      let finalData = currentPayload;
      if (typeof currentPayload === 'string') {
        try {
          finalData = JSON.parse(currentPayload);
        } catch {
          finalData = null;
        }
      }
      return {
        sha: result?.content?.sha || null,
        commitSha: result?.commit?.sha || null,
        finalData,
      };
    }

    if (putResp.status === 409 || putResp.status === 422) {
      const errMsg = await parseErrorMessage(putResp);
      const conflictError = new GitHubStorageError(
        `Sync conflict (${putResp.status}): ${errMsg}`,
        putResp.status,
        'CONFLICT'
      );
      if (typeof onConflict !== 'function') {
        throw conflictError;
      }
      lastError = conflictError;
      if (attempt < MAX_CONFLICT_RETRIES) {
        const latest = await fetchPurchasesFile({ owner, repo, token });
        currentSha = latest.exists ? latest.sha : null;
        if (latest.exists && latest.parsed) {
          const resolved = await onConflict(latest);
          if (resolved && resolved.skip) {
            return {
              sha: latest.sha || null,
              commitSha: null,
              finalData: resolved.finalData ?? latest.parsed,
              skipped: true,
            };
          }
          if (resolved !== undefined && resolved !== null) {
            currentPayload = resolved;
          }
        }
        if (retryDelayMs > 0) {
          await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
        }
        continue;
      }
      break;
    }

    if (putResp.status === 401) {
      throw new GitHubStorageError('Invalid or expired GitHub token (401).', 401, 'UNAUTHORIZED');
    }
    if (putResp.status === 403 || putResp.status === 404) {
      const errMsg = await parseErrorMessage(putResp);
      throw new GitHubStorageError(
        `Write permission error (${putResp.status}): ${errMsg}. Ensure PAT has Contents: Read and write.`,
        putResp.status,
        'WRITE_DENIED'
      );
    }

    const errMsg = await parseErrorMessage(putResp);
    throw new GitHubStorageError(`Failed to save (${putResp.status}): ${errMsg}`, putResp.status);
  }

  throw lastError || new GitHubStorageError('Failed to resolve 409 Conflict after retries.', 409, 'CONFLICT');
}

/**
 * Validates credentials on login.
 * Calls GET /repos/{owner}/{repo}/contents/purchases.json first.
 * If 404, verifies repo exists and initializes purchases.json via PUT.
 */
export async function validateAndInitLogin(credentials, createDefaultSchemaFn) {
  const { owner, repo, token } = credentials;
  if (!owner?.trim() || !repo?.trim() || !token?.trim()) {
    throw new GitHubStorageError('Please fill in GitHub Username, Repository Name, and PAT.');
  }

  const file = await fetchPurchasesFile({ owner, repo, token });
  if (file.exists) {
    return {
      initialized: false,
      sha: file.sha,
      parsed: file.parsed,
    };
  }

  // purchases.json returned 404 — verify the repo exists & is accessible before initializing
  await verifyRepositoryExists({ owner, repo, token });

  const initialSchema = createDefaultSchemaFn();
  const saved = await savePurchasesFile(
    { owner, repo, token },
    initialSchema,
    'Initialize purchases.json for Purchase Tracker'
  );

  return {
    initialized: true,
    sha: saved.sha,
    parsed: initialSchema,
  };
}
