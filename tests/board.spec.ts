import { test, expect } from '@playwright/test';
const headers = [
  'Novos',
  'Com interesse',
  'Já contactado',
  'Visita marcada',
  'Em negociação',
  'Sem interesse',
];
for (const width of [390, 768, 1440]) {
  test.describe(`Board a ${width} px`, () => {
    test.use({
      viewport: { width, height: 650 },
      hasTouch: width !== 1440,
      isMobile: width === 390,
    });
    test('seis etapas persistem, filtra e permite abrir uma ficha', async ({
      page,
    }) => {
      await page.goto('/demo');
      const board = page.getByLabel('Quadro de imóveis');
      for (const title of headers)
        await expect(
          board.getByRole('heading', { name: title }),
        ).toBeAttached();
      await expect(
        board.getByRole('region', { name: 'Sem interesse' }),
      ).toHaveText(/Sem imóveis/);
      await expect(board.locator('article [role="img"]')).toHaveCount(0);
      // Force overflow so the sticky header is tested even with compact cards.
      await board.evaluate((el) => { el.style.height = '140px'; });
      const first = board.getByRole('heading', { name: 'Novos' });
      const before = (await first.boundingBox())!.y;
      expect(
        await board.evaluate((el) => {
          el.scrollTop = 100;
          return el.scrollTop;
        }),
      ).toBeGreaterThan(0);
      expect(Math.abs((await first.boundingBox())!.y - before)).toBeLessThan(3);
      await board.evaluate((el) => {
        el.style.removeProperty('height');
        el.scrollLeft = el.scrollWidth;
      });
      const last = await board
        .getByRole('heading', { name: 'Sem interesse' })
        .boundingBox();
      expect(last!.x + last!.width).toBeLessThanOrEqual(width);
      await page
        .getByRole('textbox', { name: 'Pesquisar imóveis' })
        .fill('varanda');
      await expect(board.locator('article')).toHaveCount(1);
      await board.getByRole('button', { name: /T3 com varanda/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      if (width === 390)
        await page.getByRole('button', { name: 'Abrir navegação' }).tap();
      await page.getByRole('button', { name: 'Modo escuro' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    });
  });
}
test('pré-visualiza importação e compara atributos de tipos distintos', async ({
  page,
}) => {
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page
    .getByRole('textbox', { name: 'Conteúdo' })
    .fill(
      JSON.stringify({
        schemaVersion: 1,
        runId: 'example',
        observedAt: '2026-11-28T09:30:00Z',
        items: [
          {
            source: 'example',
            url: 'https://example.com/a',
            type: 'land',
            title: 'Registo fictício',
            location: 'Retaxo',
          },
        ],
      }),
    );
  await page.getByRole('button', { name: 'Validar e pré-visualizar' }).click();
  await expect(page.getByText('1 anúncios válidos')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Confirmar importação' }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Comparador' }).click();
  await page
    .getByRole('checkbox', { name: 'Terreno com vista aberta' })
    .check();
  await page
    .getByRole('checkbox', { name: 'T3 com varanda e garagem' })
    .check();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByText('€/m² de terreno')).toHaveCount(0);
});
test('a entrada privada impede acesso anónimo', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByText('Espaço privado por convite')).toBeVisible();
  expect((await request.get('/api/radar')).status()).toBe(401);
  expect((await request.post('/api/ingest', { data: {} })).status()).toBe(404);
});
test('mostra os marcadores conhecidos, a atribuição e a ficha do mapa', async ({
  page,
}) => {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await expect(page.getByRole('link', { name: 'OpenStreetMap' })).toBeVisible();
  await page
    .getByTitle('Terreno com vista aberta · coordenadas aproximadas')
    .click();
  await page
    .locator('.leaflet-popup')
    .getByRole('button', {
      name: 'Terreno com vista aberta · coordenadas aproximadas',
    })
    .click();
  await expect(
    page
      .getByRole('dialog')
      .getByText('Coordenadas aproximadas', { exact: true }),
  ).toBeVisible();
});

test('mostra estrelas e filtra a avaliação mínima no quadro', async ({ page }) => {
  await page.goto('/demo');
  const board = page.getByLabel('Quadro de imóveis');
  await expect(board.getByRole('meter')).toHaveCount(3);
  await page.getByRole('button', { name: 'Filtros' }).click();
  await page.getByRole('combobox', { name: 'Avaliação mínima' }).selectOption('5');
  await expect(board.locator('article')).toHaveCount(1);
  await expect(board.getByRole('meter')).toHaveAttribute('aria-valuenow', '5');
  await board.getByRole('button', { name: /T3 com varanda/ }).click();
  await expect(page.getByRole('dialog').getByRole('meter')).toHaveAttribute(
    'aria-valuenow',
    '5',
  );
});
