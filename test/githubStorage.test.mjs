import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { encodeUtf8Base64, savePurchasesFile } from '../js/githubStorage.js';
import { threeWayMerge } from '../js/merge.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function encodeContentsResponse(obj, sha) {
  const json = JSON.stringify(obj);
  return new Response(
    JSON.stringify({
      sha,
      size: Buffer.byteLength(json, 'utf8'),
      content: encodeUtf8Base64(json),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('githubStorage conflict resolution', () => {
  it('uses expectedSha directly and performs three-way merge + retry on 409/422', async () => {
    const base = {
      app: 'Purchase Tracker',
      version: '2.3.6',
      exportedAt: '2026-10-01T10:00:00.000',
      groups: [{ id: 'g1', name: 'Trip', isTemplate: false, isPinned: false }],
      subGroups: [],
      categories: ['Other'],
      currencySymbol: '₹',
      items: [
        { id: 'i1', groupId: 'g1', name: 'Jacket', plannedPrice: 1000, category: 'Other' },
        { id: 'i2', groupId: 'g1', name: 'Helmet', plannedPrice: 2000, category: 'Other' },
      ],
    };

    const local = {
      ...base,
      items: [
        { id: 'i1', groupId: 'g1', name: 'Jacket Local', plannedPrice: 1200, category: 'Other' },
        { id: 'i2', groupId: 'g1', name: 'Helmet', plannedPrice: 2000, category: 'Other' },
      ],
    };

    const remote = {
      ...base,
      items: [
        { id: 'i1', groupId: 'g1', name: 'Jacket', plannedPrice: 1000, category: 'Other' },
        { id: 'i2', groupId: 'g1', name: 'Helmet Remote', plannedPrice: 2500, category: 'Other' },
      ],
    };

    const calls = [];
    const putShas = [];
    let finalPushed = null;

    globalThis.fetch = async (url, init = {}) => {
      const method = init.method || 'GET';
      calls.push(method);
      if (method === 'GET') {
        return encodeContentsResponse(remote, 'sha_remote_2');
      }
      const body = JSON.parse(init.body);
      putShas.push(body.sha);
      if (putShas.length === 1) {
        return new Response(JSON.stringify({ message: 'conflict' }), { status: 409 });
      }
      finalPushed = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
      return new Response(
        JSON.stringify({ content: { sha: 'sha_merged_3' }, commit: { sha: 'c3' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await savePurchasesFile(
      { owner: 'u', repo: 'r', token: 't' },
      local,
      'Sync',
      {
        expectedSha: 'sha_base_1',
        retryDelayMs: 0,
        onConflict: async (remoteFile) => threeWayMerge(base, local, remoteFile.parsed),
      }
    );

    assert.deepEqual(calls, ['PUT', 'GET', 'PUT']);
    assert.deepEqual(putShas, ['sha_base_1', 'sha_remote_2']);
    assert.equal(result.sha, 'sha_merged_3');
    assert.equal(finalPushed.items.find((i) => i.id === 'i1').name, 'Jacket Local');
    assert.equal(finalPushed.items.find((i) => i.id === 'i2').name, 'Helmet Remote');
  });

  it('throws CONFLICT immediately on 409/422 without retrying when no onConflict handler is provided', async () => {
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      calls.push(init.method || 'GET');
      return new Response(JSON.stringify({ message: 'conflict' }), { status: 409 });
    };

    await assert.rejects(
      () =>
        savePurchasesFile(
          { owner: 'u', repo: 'r', token: 't' },
          { groups: [], items: [] },
          'Init',
          { expectedSha: 'sha_1', retryDelayMs: 0 }
        ),
      (err) => err?.code === 'CONFLICT' && err?.status === 409
    );

    assert.deepEqual(calls, ['PUT']);
  });
});
