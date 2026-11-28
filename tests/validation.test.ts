import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batch, canonical, fieldsSchema, readJson } from '../lib/validation';
import { date, rate } from '../lib/model';
const item = {
  source: ' EXAMPLE ',
  url: 'https://example.com/imovel/?utm_source=a&b=3&a=2#info',
  type: 'land',
  title: 'Terreno fictício',
  location: 'Retaxo',
};
const input = {
  schemaVersion: 1,
  runId: 'example',
  observedAt: '2026-11-28T09:30:00+00:00',
  items: [item],
};
test('normalizes URLs and origin, preserves unknowns and accepts a source failure', () => {
  const output = batch.parse(input);
  assert.equal(output.items[0].source, 'example');
  assert.equal(output.items[0].url, 'https://example.com/imovel?a=2&b=3');
  assert.equal(output.items[0].footprintM2, undefined);
  assert.equal(canonical('https://example.com'), 'https://example.com/');
  assert.equal(
    batch.safeParse({
      ...input,
      items: [],
      errors: [{ source: 'example', message: 'Sem acesso' }],
    }).success,
    true,
  );
});
test('rejects unsafe URL schemes, unsupported versions, half coordinates and unavailable without evidence', () => {
  for (const value of [
    { ...item, url: 'file:///tmp/demo' },
    { ...item, url: 'https://u:p@example.com' },
    { ...item, lat: 42 },
    { ...item, availability: 'unavailable' },
  ]) {
    assert.equal(batch.safeParse({ ...input, items: [value] }).success, false);
  }
  assert.equal(batch.safeParse({ ...input, schemaVersion: 2 }).success, false);
  assert.equal(
    fieldsSchema.safeParse({ ...item, priceCents: 2.5 }).success,
    false,
  );
});
test('uses the corresponding area for price per square metre', () => {
  assert.equal(
    rate({
      type: 'apartment',
      title: 'T3',
      location: 'CB',
      priceCents: 20000000,
      grossAreaM2: 120,
    }),
    null,
  );
  assert.equal(
    rate({
      type: 'land',
      title: 'Terreno',
      location: 'CB',
      priceCents: 2000000,
      totalAreaM2: 1000,
      footprintM2: 160,
    }),
    2000,
  );
});
test('bounds the request stream before JSON parsing', async () => {
  await assert.rejects(
    readJson(
      new Request('http://localhost', { method: 'POST', body: '"long"' }),
      4,
    ),
    /excede/,
  );
  assert.deepEqual(
    await readJson(
      new Request('http://localhost', { method: 'POST', body: '{"ok":true}' }),
    ),
    { ok: true },
  );
});

test('formats the calendar date in Lisbon with four year digits', () => {
  assert.equal(date('2026-07-01T23:15:00Z'), '02/07/2026');
});
