import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importFeed } from '../scripts/import-feed';

const options = {
  origin: 'https://radar.example',
  feedUrl: 'https://feed.example/radar.json',
  feedToken: 'feed-test-token',
  ingestToken: 'a'.repeat(64),
};

test('valida e envia o lote sem trocar as credenciais entre serviços', async () => {
  const batch = {
    schemaVersion: 1,
    runId: 'test-run-1',
    observedAt: '2026-11-28T09:30:00Z',
    items: [],
  };
  const calls: { url: string; request?: RequestInit }[] = [];
  const result = await importFeed(options, async (url, request) => {
    calls.push({ url: String(url), request });
    return Response.json(calls.length === 1 ? batch : { created: 0, replayed: true });
  });
  assert.equal(calls[0].url, options.feedUrl);
  assert.equal(new Headers(calls[0].request?.headers).get('Authorization'), 'Bearer ' + options.feedToken);
  assert.equal(calls[1].url, options.origin + '/api/ingest');
  assert.equal(new Headers(calls[1].request?.headers).get('Authorization'), 'Bearer ' + options.ingestToken);
  assert.equal(calls[1].request?.method, 'POST');
  assert.equal(calls[1].request?.body, JSON.stringify(batch));
  assert.ok(calls.every(({ request }) => request?.redirect === 'error'));
  assert.deepEqual(result, { created: 0, replayed: true });
});

test('rejeita dados inválidos antes de contactar o Radar', async () => {
  let requests = 0;
  await assert.rejects(
    importFeed(options, async () => {
      requests += 1;
      return Response.json({ invalid: true });
    }),
    /Dados inválidos/,
  );
  assert.equal(requests, 1);
});
