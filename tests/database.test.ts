import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const w = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const owner = '20000000-0000-4000-8000-000000000001';
const member = '20000000-0000-4000-8000-000000000002';
const stranger = '20000000-0000-4000-8000-000000000003';
const a = {
  source: 'example',
  externalId: 'listing-1',
  url: 'https://example.com/a',
  type: 'land',
  title: 'Terreno fictício',
  location: 'Retaxo',
  priceCents: 2800000,
  availability: 'unknown',
};
const batch = (runId: string, observedAt: string, items: object[]) => ({
  action: 'import',
  batch: { schemaVersion: 1, runId, observedAt, items },
});
const mutate = async (workspace: string, payload: object) =>
  (
    await db.query<{ result: Record<string, unknown> }>(
      'select public.radar_mutate($1,$2::jsonb) as result',
      [workspace, JSON.stringify(payload)],
    )
  ).rows[0].result;
async function user(id: string) {
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
}
before(async () => {
  await db.exec(`
    create role authenticated; create role anon; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
     $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  `);
  for (const file of (await readdir('supabase/migrations')).sort()) {
    await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
  }
  await db.exec(`
    insert into auth.users values ('${owner}'),('${member}'),('${stranger}');
    insert into workspaces(id,name) values ('${w}','Casal fictício'),('${other}','Outro espaço');
    insert into workspace_members values ('${w}','${owner}','owner'),('${w}','${member}','member'),('${other}','${stranger}','owner');
  `);
});
after(() => db.close());
test('RLS, workspace membership and role grants', async () => {
  await user(owner);
  assert.equal((await db.query('select * from workspaces')).rows.length, 1);
  await assert.rejects(
    db.query('insert into workspace_members values ($1,$2,$3)', [
      other,
      owner,
      'owner',
    ]),
    /permission denied/,
  );
  await assert.rejects(
    mutate(other, { action: 'criteria', value: 'bad' }),
    /42501|insufficient_privilege/,
  );
  const property = await mutate(w, {
    action: 'save',
    data: { title: 'Teste', type: 'land', location: 'Retaxo' },
  });
  await user(member);
  assert.equal(
    (await db.query('select * from properties where id=$1', [property.id])).rows
      .length,
    1,
  );
  await user(stranger);
  assert.equal(
    (await db.query('select * from properties where id=$1', [property.id])).rows
      .length,
    0,
  );
  assert.deepEqual(
    await mutate(other, {
      action: 'move',
      id: property.id,
      status: 'interested',
    }),
    { missing: true },
  );
  await db.exec('reset role; set role anon');
  await assert.rejects(
    db.query('select * from properties'),
    /permission denied/,
  );
  await assert.rejects(
    mutate(w, { action: 'criteria', value: 'bad' }),
    /permission denied/,
  );
});
test('idempotence, imported price changes, stale observations, overrides and notes', async () => {
  await user(owner);
  const original = batch('initial', '2026-11-28T09:30:00Z', [a]);
  assert.equal((await mutate(w, original)).created, 1);
  assert.equal((await mutate(w, original)).replayed, true);
  assert.equal(
    (
      await mutate(
        w,
        batch('initial', '2026-11-28T09:30:00Z', [{ ...a, priceCents: 1 }]),
      )
    ).conflict,
    true,
  );
  const { id } = (
    await db.query<{ id: string }>(
      "select id from properties where observed->>'title'='Terreno fictício'",
    )
  ).rows[0];
  await mutate(w, { action: 'move', id, status: 'interested' });
  await mutate(w, {
    action: 'entry',
    id,
    kind: 'note',
    body: 'Confirmar implantação',
  });
  await mutate(w, {
    action: 'save',
    id,
    data: {
      title: 'Título manual',
      type: a.type,
      location: a.location,
      priceCents: a.priceCents,
    },
  });
  const next = batch('reduction', '2026-11-29T09:30:00Z', [
    { ...a, priceCents: 2500000, location: 'Cebolais de Cima' },
  ]);
  const parallel = await Promise.all([mutate(w, next), mutate(w, next)]);
  assert.equal(parallel.filter((r) => r.replayed).length, 1);
  assert.equal(parallel[0].priceChanges, 1);
  assert.equal(
    (
      await mutate(
        w,
        batch('stale', '2026-11-27T09:30:00Z', [{ ...a, priceCents: 1 }]),
      )
    ).older,
    1,
  );
  const state = (
    await db.query<{ status: string; effective: unknown }>(
      'select status,observed||manual as effective from properties where id=$1',
      [id],
    )
  ).rows[0];
  assert.equal(state.status, 'interested');
  assert.deepEqual(state.effective, {
    source: a.source,
    url: a.url,
    type: a.type,
    title: 'Título manual',
    location: 'Cebolais de Cima',
    priceCents: 2500000,
    availability: 'unknown',
  });
  assert.equal(
    (await db.query('select * from price_history where property_id=$1', [id]))
      .rows.length,
    2,
  );
  assert.equal(
    (
      await db.query('select * from property_entries where property_id=$1', [
        id,
      ])
    ).rows.length,
    1,
  );
  const alias = {
    ...a,
    url: 'https://example.com/a-republished',
    priceCents: 2500000,
  };
  assert.equal(
    (await mutate(w, batch('alias', '2026-11-30T09:30:00Z', [alias]))).created,
    0,
  );
  assert.equal(
    (
      await mutate(
        w,
        batch('alias-only', '2026-12-01T09:30:00Z', [
          { ...alias, externalId: null },
        ]),
      )
    ).updated,
    1,
  );
  await mutate(w, { action: 'delete', id, suppress: true });
  assert.equal(
    (
      await mutate(
        w,
        batch('suppression', '2026-12-02T09:30:00Z', [
          { ...alias, externalId: null },
        ]),
      )
    ).suppressed,
    1,
  );
});
test('integration role, source error reporting and sustained request limit', async () => {
  await user(member);
  await assert.rejects(
    db.query('select radar_ingest($1,$2::jsonb)', [w, '{}']),
    /permission denied/,
  );
  await db.exec('reset role; set role service_role');
  const body = JSON.stringify({
    ...batch('feed', '2026-11-28T09:30:00Z', []).batch,
    errors: [{ source: 'example', message: 'Sem dados' }],
  });
  const call = () =>
    db.query<{ result: Record<string, unknown> }>(
      'select radar_ingest($1,$2::jsonb) as result',
      [w, body],
    );
  assert.equal((await call()).rows[0].result.sourceErrors, 1);
  for (let i = 0; i < 9; i++)
    assert.equal((await call()).rows[0].result.replayed, true);
  assert.deepEqual((await call()).rows[0].result, { limited: true });
});
