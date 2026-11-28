import { test, expect, type BrowserContext } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
const origin = 'http://127.0.0.1:3211';
const secret = process.env.SUPABASE_SECRET_KEY;
const api = process.env.NEXT_PUBLIC_SUPABASE_URL;
const container =
  process.env.RADAR_TEST_DB_CONTAINER ?? 'supabase_db_radar-imobiliario';
function sql(statement: string) {
  if (process.env.RADAR_TEST_SQL_COMMAND) {
    execFileSync(process.env.RADAR_TEST_SQL_COMMAND, [statement], {
      stdio: 'pipe',
    });
    return;
  }
  execFileSync(
    'docker',
    [
      'exec',
      container,
      'psql',
      '-X',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-c',
      statement,
    ],
    { stdio: 'pipe' },
  );
}
test('dois convites, separação entre espaços, persistência e histórico de preços', async ({
  browser,
}) => {
  if (!secret || !api || new URL(api).hostname !== '127.0.0.1')
    throw new Error(
      'A suite live exige o Supabase Docker local com chaves de teste.',
    );
  const db = createClient(api, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const alphabet = ['owner', 'member', 'other'];
  const invites = [];
  const clients: BrowserContext[] = [];
  const names = [
    process.env.RADAR_INGEST_WORKSPACE_ID ?? randomUUID(),
    randomUUID(),
  ];
  if (!names.every((id) => /^[a-f0-9-]{36}$/i.test(id)))
    throw new Error('UUID do espaço de teste inválido.');
  const tokenSuffix = randomUUID();
  try {
    for (const kind of alphabet) {
      const { data, error } = await db.auth.admin.generateLink({
        type: 'invite',
        email: kind + '-' + tokenSuffix + '@example.com',
      });
      if (error) throw error;
      invites.push(data);
    }
    sql(
      'insert into public.workspaces(id,name) values (' +
        [names[0], 'Radar fictício'].map((s) => "'" + s + "'").join(',') +
        "),('" +
        names[1] +
        "','Segundo espaço fictício'); " +
        'insert into public.workspace_members(workspace_id,user_id,role) values ' +
        invites
          .map(
            (v, i) =>
              "('" +
              names[i === 2 ? 1 : 0] +
              "','" +
              v.user.id +
              "','" +
              (i === 1 ? 'member' : 'owner') +
              "')",
          )
          .join(',') +
        ';',
    );
    for (let i = 0; i < invites.length; i++)
      clients.push(
        await browser.newContext({
          hasTouch: i === 0,
          viewport: { width: 1280, height: 850 },
        }),
      );
    const pages = await Promise.all(clients.map((c) => c.newPage()));
    for (let i = 0; i < pages.length; i++) {
      await pages[i].goto(
        origin +
          '/auth/confirm?type=invite&token_hash=' +
          encodeURIComponent(invites[i].properties.hashed_token),
      );
      await expect(
        pages[i].getByRole('heading', { name: 'Board de imóveis' }),
      ).toBeVisible();
    }
    const [first, second, third] = pages;
    const anonymous = await browser.newContext();
    clients.push(anonymous);
    const replay = await anonymous.newPage();
    await replay.goto(
      origin +
        '/auth/confirm?type=invite&token_hash=' +
        encodeURIComponent(invites[0].properties.hashed_token),
    );
    await expect(replay.getByText('A ligação é inválida ou expirou.')).toBeVisible();
    expect((await replay.request.get(origin + '/api/radar')).status()).toBe(401);
    await first.getByRole('button', { name: 'Imóvel', exact: true }).click();
    await first.getByLabel('Título').fill('Imóvel criado no teste');
    await first.getByLabel('Localização').fill('Retaxo');
    await first.getByLabel('Preço (€)', { exact: true }).fill('28400');
    await first.getByRole('button', { name: 'Guardar imóvel' }).click();
    await expect(first.getByRole('dialog')).toHaveCount(0);
    const created = first.getByRole('button', {
      name: /^Imóvel criado no teste/,
    });
    await expect(created).toBeVisible();
    const grip = first.getByRole('button', {
      name: 'Mover Imóvel criado no teste',
    });
    await grip.focus();
    await first.keyboard.press('Space');
    await first.keyboard.press('ArrowRight');
    await first.keyboard.press('Space');
    await expect(
      first
        .getByRole('region', { name: 'Com interesse' })
        .getByRole('button', { name: /^Imóvel criado no teste/ }),
    ).toBeVisible();
    const touch = await clients[0].newCDPSession(first);
    const box = (await grip.boundingBox())!;
    const lane = (await first
      .getByRole('region', { name: 'Já contactado' })
      .boundingBox())!;
    const y = Math.round(box.y + box.height / 2);
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(box.x + box.width / 2), y }],
    });
    await expect(grip).toHaveAttribute('aria-pressed', 'true');
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(lane.x + lane.width / 2), y }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await expect(
      first
        .getByRole('region', { name: 'Já contactado' })
        .getByRole('button', { name: /^Imóvel criado no teste/ }),
    ).toBeVisible();
    await second.reload();
    await expect(
      second
        .getByRole('region', { name: 'Já contactado' })
        .getByRole('button', { name: /^Imóvel criado no teste/ }),
    ).toBeVisible();
    await third.reload();
    await expect(third.getByText('Imóvel criado no teste')).toHaveCount(0);

    const file = {
      schemaVersion: 1,
      runId: 'fiction-initial',
      observedAt: '2026-11-28T09:30:00Z',
      items: [
        {
          source: 'ficticio',
          externalId: '1',
          url: 'https://example.com/a',
          type: 'land',
          title: 'Terreno fictício importado',
          location: 'Retaxo',
          priceCents: 2800000,
        },
      ],
    };
    async function importFile(payload: typeof file) {
      await first.getByRole('button', { name: 'Configurações' }).click();
      await first
        .getByRole('textbox', { name: 'Conteúdo' })
        .fill(JSON.stringify(payload));
      await first
        .getByRole('button', { name: 'Validar e pré-visualizar' })
        .click();
      await first.getByRole('button', { name: 'Confirmar importação' }).click();
      await expect(
        first.getByRole('button', { name: 'Confirmar importação' }),
      ).toHaveCount(0);
    }
    await importFile(file);
    await importFile(file);
    await expect(first.getByText(/execução repetida/)).toBeVisible();
    await first.getByRole('button', { name: 'Board', exact: true }).click();
    await first
      .getByRole('button', { name: /^Terreno fictício importado/ })
      .click();
    await first.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('contacted');
    const notes = first
      .locator('section')
      .filter({
        has: first.getByRole('heading', { name: 'Notas partilhadas' }),
      });
    await notes.getByRole('button', { name: 'Adicionar' }).click();
    await notes.getByLabel('Nota').fill('Nota fictícia partilhada');
    await notes.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(notes.getByText('Nota fictícia partilhada')).toBeVisible();
    await first.getByRole('button', { name: 'Fechar ficha' }).click();
    await importFile({
      ...file,
      runId: 'fiction-drop',
      observedAt: '2026-11-29T09:30:00Z',
      items: [{ ...file.items[0], priceCents: 2580000 }],
    });
    await second.reload();
    const contacted = second.getByRole('region', { name: 'Já contactado' });
    await expect(
      contacted.getByRole('button', { name: /^Terreno fictício importado/ }),
    ).toHaveCount(1);
    await contacted
      .getByRole('button', { name: /^Terreno fictício importado/ })
      .click();
    await expect(second.getByText('Nota fictícia partilhada')).toBeVisible();
    await expect(
      second.getByRole('dialog').getByText(/28.000|28 000|28 000/),
    ).toBeVisible();
    const token = process.env.RADAR_TEST_TOKEN;
    if (token) {
      const integration = {
        ...file,
        runId: 'fiction-endpoint',
        observedAt: '2026-11-30T09:30:00Z',
        items: [{ ...file.items[0], priceCents: 2480000 }],
      };
      const endpoint = origin + '/api/ingest';
      expect(
        (await first.request.post(endpoint, { data: integration })).status(),
      ).toBe(401);
      const responses = await Promise.all(
        Array.from({ length: 2 }, () =>
          first.request.post(endpoint, {
            headers: { Authorization: 'Bearer ' + token },
            data: integration,
          }),
        ),
      );
      for (const response of responses) expect(response.status()).toBe(200);
      const reports = await Promise.all(
        responses.map((response) => response.json()),
      );
      expect(reports.filter((report) => report.replayed)).toHaveLength(1);
      expect(reports.every((report) => report.priceChanges === 1)).toBe(true);
    }
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    sql(
      "delete from public.workspaces where id in ('" +
        names.join("','") +
        "');",
    );
    for (const v of invites) await db.auth.admin.deleteUser(v.user.id);
  }
});
