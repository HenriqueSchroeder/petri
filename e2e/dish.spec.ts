import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const DISH = '/?size=128&seed=7';

const ADVANCED = `${DISH}&nivel=avancado`;

const value = async (page: Page, name: string) =>
  Number((await page.locator(`[data-measure=${name}]`).first().innerText()).replace(/[.%]/g, '').replace(',', '.'));
const brush = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Outros pincéis' }).click();
  await page.getByRole('button', { name }).click();
};

async function open(page: Page, address = DISH) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(address);
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(0);
  return problems;
}

/** Colors at a few points of the dish, read from what is really on screen. */
async function dishPixels(page: Page) {
  const shot = (await page.locator('#dish').screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
    if (!g) throw new Error('No 2D context');
    g.drawImage(image, 0, 0);
    const { data: rgba } = g.getImageData(0, 0, image.width, image.height);
    const colors = new Set<number>();
    for (let i = 0; i < rgba.length; i += 4 * 97) {
      colors.add(((rgba[i] ?? 0) << 16) | ((rgba[i + 1] ?? 0) << 8) | (rgba[i + 2] ?? 0));
    }
    return colors.size;
  }, shot);
}

test('the dish is drawn and evolves without errors', async ({ page }) => {
  const problems = await open(page);
  const early = await value(page, 'population');
  await expect.poll(() => value(page, 'population')).toBeGreaterThan(early);
  expect(await dishPixels(page)).toBeGreaterThan(100);
  await expect(page.locator('#error')).toBeHidden();
  expect(problems).toEqual([]);
});

test('a quick click paints even while paused', async ({ page }) => {
  await open(page);
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(60);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await brush(page, 'Raspar');
  await page.locator('#radius').fill('70');
  await page.waitForTimeout(1_000);
  const before = await value(page, 'population');
  const step = await value(page, 'step');
  await page.locator('#dish').click();
  await expect.poll(() => value(page, 'population')).toBeLessThan(before / 2);
  expect(await value(page, 'step')).toBe(step);
});

test('poisoning the whole dish kills most cells', async ({ page }) => {
  await open(page);
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(120);
  const before = await value(page, 'population');
  await page.getByRole('button', { name: 'Envenenar a placa' }).click();
  await expect.poll(() => value(page, 'population')).toBeLessThan(before * 0.7);
});

test('the address identifies the dish on screen', async ({ page }) => {
  await open(page);
  const seed = () => new URL(page.url()).searchParams.get('seed') ?? '';
  await page.getByRole('button', { name: 'Outra placa' }).click();
  await expect.poll(seed).not.toBe('7');
  const drawn = seed();
  await expect(page.locator('[data-measure=seed]')).toHaveText(drawn);
  await page.getByRole('button', { name: 'Repetir' }).click();
  expect(seed()).toBe(drawn);
  await page.reload();
  await expect(page.locator('[data-measure=seed]')).toHaveText(drawn);
});

test('each color mode explains itself', async ({ page }) => {
  await open(page);
  await expect(page.locator('#reading').getByText('Não resiste')).toBeHidden();
  await page.getByRole('button', { name: 'Resistência' }).click();
  await expect(page.locator('#reading').getByText('Não resiste')).toBeVisible();
  await page.getByRole('button', { name: 'Cérebro' }).click();
  await expect(page.locator('#reading').getByText('8 neurônios')).toBeVisible();
  expect(await value(page, 'neurons')).toBeGreaterThan(1);
});

test('the guide explains the project and leads to the method', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Entenda' }).click();
  const guide = page.getByRole('dialog');
  await expect(guide.getByText('Uma placa cheia de seres inventados')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'Entenda' }).click();
  await guide.getByRole('button', { name: 'Ver a parte técnica' }).click();
  await expect(guide).toBeHidden();
  await expect(page.getByText('compute shaders')).toBeVisible();
});

for (const width of [1920, 1366, 1280, 1024, 390]) {
  for (const level of ['simples', 'avancado']) {
    test(`nothing overlaps or overflows at ${width}px, ${level}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : Math.round(width * 0.5625) });
      await open(page, `${DISH}&nivel=${level}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const all = ['h1', '#levels', '#readout', '#flood', '#toolbox', '#reading', '#speeds', '#bench'];
      const boxes = [];
      for (const name of all) {
        const box = await page.locator(name).boundingBox();
        if (box) boxes.push({ name, ...box });
      }
      expect(boxes.length).toBeGreaterThan(4);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          if (a.name === '#levels' && b.name === '#bench') continue; // it sits on the bench
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart, `${a.name} and ${b.name}`).toBe(true);
        }
      }
    });
  }
}

test('space pauses and resumes, even right after clicking a button', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outra placa' }).click();
  const seed = await page.locator('[data-measure=seed]').innerText();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-measure=seed]')).toHaveText(seed);
});

test('the brush works from the keyboard', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await brush(page, 'Raspar');
  await page.locator('#radius').fill('70');
  await page.waitForTimeout(1_000);
  const before = await value(page, 'population');
  await page.locator('#dish').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect.poll(() => value(page, 'population')).toBeLessThan(before);
});

test('examining a cell pauses the dish and follows the cell until it dies', async ({ page }) => {
  const problems = await open(page);
  await page.getByRole('button', { name: 'Rápida' }).click(); // a software GPU draws few frames per second
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(300);
  await page.getByRole('button', { name: 'Examinar uma célula' }).click();
  await expect(page.getByText('Agora clique em uma célula')).toBeVisible();
  const xray = page.locator('#xray');
  // Beside the glass, where the canvas has no cell.
  const nowhere = { x: 1000, y: 360 };
  await page.mouse.click(nowhere.x, nowhere.y);
  await expect(xray.locator('#xray-status')).toContainText('Não há célula viva');

  await page.locator('#dish').click();
  await expect(xray.locator('#xray-id')).toHaveText(/^Família \d+, geração [\d.]+, idade \d+ passos?$/);
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await expect(xray.locator('tbody tr')).toHaveCount(3);
  await expect(xray.locator('#xray-verdict')).not.toBeEmpty();
  await page.mouse.click(nowhere.x, nowhere.y);
  await page.waitForTimeout(1000); // longer than one refresh of the panel
  await expect(xray.locator('#xray-status')).toContainText('ainda mostra a anterior');
  await page.locator('#dish').click();
  await expect(xray.locator('#xray-status')).toBeEmpty();
  await xray.locator('summary').focus();
  await page.keyboard.press('Space');
  await expect(xray.locator('#brain')).toBeVisible();
  await expect(xray.locator('#xray-neurons')).toHaveText(/^[1-8] neurônios?$/);
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');

  const all = await page.locator('#dish').screenshot();
  await xray.getByRole('button', { name: 'Acender a família dela' }).click();
  await page.waitForTimeout(500);
  expect((await page.locator('#dish').screenshot()).equals(all)).toBe(false);

  await page.getByRole('button', { name: 'Rápida' }).click();
  await expect(xray.locator('#xray-status')).toContainText('morreu');
  await xray.getByRole('button', { name: 'Fechar' }).click();
  await expect(xray).toBeHidden();
  await expect(page.locator('#left')).toBeVisible();
  expect(problems).toEqual([]);
});

test('closing the panel lets the dish run again', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Rápida' }).click(); // a software GPU draws few frames per second
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(300);
  await page.locator('#dish').click();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Fechar' }).press('Enter');
  await expect(page.locator('#dish')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'false');
});

test('the family tree lights a branch on the dish and starts over with a new dish', async ({ page }) => {
  const problems = await open(page, ADVANCED);
  await page.getByRole('tab', { name: 'Árvore' }).click();
  const rows = page.locator('#tree-rows button:not([aria-disabled="true"])');
  await page.getByRole('button', { name: 'Rápida' }).click();
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(220);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await page.waitForTimeout(500);
  expect(await rows.count()).toBeGreaterThan(1);
  const all = await page.locator('#dish').screenshot();
  await rows.first().click();
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  expect((await page.locator('#dish').screenshot()).equals(all)).toBe(false);
  await rows.first().click();
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('tab', { name: 'Montar' }).click();
  await page.getByRole('button', { name: 'Sortear outra' }).click();
  await page.getByRole('tab', { name: 'Árvore' }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByText('A árvore aparece quando')).toBeVisible();
  expect(problems).toEqual([]);
});

test('switching levels keeps the dish running and stays in the address', async ({ page }) => {
  await open(page);
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(60);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await page.waitForTimeout(1_000);
  const before = [await value(page, 'step'), await value(page, 'population')];
  await page.getByRole('button', { name: 'Avançado' }).click();
  await expect(page.getByRole('tab', { name: 'Montar' })).toBeVisible();
  await expect(page).toHaveURL(/nivel=avancado/);
  await page.waitForTimeout(1_000);
  expect([await value(page, 'step'), await value(page, 'population')]).toEqual(before);
  await page.getByRole('tab', { name: 'Montar' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Medir' })).toBeFocused();
  await expect(page.locator('#panel-measures')).toBeVisible();
  await page.getByRole('button', { name: 'Simples' }).click();
  await expect(page.getByRole('tab', { name: 'Medir' })).toBeHidden();
  await expect(page).not.toHaveURL(/nivel/);
});

test('the first dose shows the resistance, unless the person chose what to see', async ({ page }) => {
  await open(page);
  const pressed = (name: string) => expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Envenenar a placa' }).click();
  await pressed('Resistência');
  await page.getByRole('button', { name: 'Espécie' }).click();
  await page.getByRole('button', { name: 'Envenenar a placa' }).click();
  await page.waitForTimeout(500);
  await pressed('Espécie');
});

test('a new setup starts another dish and a bad value does not', async ({ page }) => {
  await open(page, ADVANCED);
  const start = page.getByRole('button', { name: 'Começar placa nova' });
  await page.getByLabel('Luz').fill('9');
  await expect(page.getByText('Use um número de 0 a 2.')).toBeVisible();
  await start.click();
  await expect(page.getByLabel('Luz')).toBeFocused();
  expect(page.url()).not.toContain('light');

  await page.getByLabel('Luz').fill('0.5');
  await page.getByLabel('Neurônios no início').selectOption('3');
  await page.getByLabel('Ganhar ou perder neurônio (%)').fill('0');
  await expect(page.locator('#setup-status')).toHaveText('3 mudanças esperam a próxima placa.');
  await start.click();
  await expect(page.locator('#setup-status')).toHaveText('A placa atual já usa estas regras.');
  expect(new URL(page.url()).search).toBe('?seed=7&size=128&light=0.5&neurons=3&resize=0&nivel=avancado');
  await expect.poll(() => value(page, 'neurons')).toBe(3);

  await page.getByLabel('Tamanho da grade').selectOption('256');
  await start.click();
  await expect(page).toHaveURL(/size=256/);
  await expect(page.getByLabel('Luz')).toHaveValue('0.5');
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(0);
});

test('a scheduled dose lands on its step and the link carries it', async ({ page }) => {
  await open(page, ADVANCED);
  await page.getByLabel('Passo', { exact: true }).fill('61');
  await page.getByRole('button', { name: 'Agendar' }).click();
  await expect(page.locator('#doses li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Começar placa nova' }).click();
  await expect(page.locator('#link')).toHaveValue(/doses=61x0\.6/);
  await page.getByRole('button', { name: 'Rápida' }).click();
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(61);
  await expect.poll(() => value(page, 'tolerance')).toBeGreaterThan(40);
});

test('the link says when brush strokes make the dish impossible to repeat', async ({ page }) => {
  await open(page, ADVANCED);
  await expect(page.locator('#link-note')).toContainText('Leva a semente');
  await page.locator('#tools').getByRole('button', { name: 'Açúcar' }).click();
  await page.locator('#dish').click();
  await expect(page.locator('#link-note')).toContainText('pinceladas, que não cabem no link');
  await page.getByRole('button', { name: 'Repetir esta' }).click();
  await expect(page.locator('#link-note')).toContainText('Leva a semente');
});

test('the measures can be taken away with the setup', async ({ page }) => {
  await open(page, `${ADVANCED}&light=1.5`);
  await page.getByRole('tab', { name: 'Medir' }).click();
  await expect.poll(() => page.locator('#samples tr').count()).toBeGreaterThan(2);
  const read = async (button: string) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: button }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/^placa-7-passo-\d+\.(csv|json)$/);
    return readFileSync(await file.path(), 'utf8');
  };
  const { setup, samples } = JSON.parse(await read('Baixar JSON'));
  expect(setup).toMatchObject({ seed: 7, size: 128, light: 1.5 });
  expect(samples.length).toBeGreaterThan(2);
  expect((await read('Baixar CSV')).split('\n')[0]).toContain('step,population,occupied');
});

test('a suggestion opens a prefilled issue and sends nothing by itself', async ({ page, context }) => {
  await context.route('https://github.com/**', (route) => route.fulfill({ body: 'stub' }));
  await open(page);
  await page.getByRole('button', { name: 'Sugerir' }).click();
  const send = page.getByRole('button', { name: 'Continuar no GitHub' });
  await send.click();
  await expect(page.getByText('Escreva a sugestão antes')).toBeVisible();
  await page.getByLabel('Sua sugestão').fill('Luz & sombra?\nmais');
  const popup = page.waitForEvent('popup');
  await send.click();
  const opened = await popup;
  await opened.waitForURL('https://github.com/**');
  const url = new URL(opened.url());
  expect(url.origin + url.pathname).toBe('https://github.com/HenriqueSchroeder/petri/issues/new');
  expect(url.searchParams.get('title')).toBe('[ideia] Luz & sombra?');
  expect(url.searchParams.get('body')).toContain('seed=7');
});

test('a hostile address falls back to the default rules', async ({ page }) => {
  const problems = await open(
    page,
    '/?size=128&seed=%3Cscript%3E&light=1e9&neurons=-4&doses=1x1,x&x=%22%3E&nivel=admin',
  );
  expect(new URL(page.url()).search).toMatch(/^\?seed=\d+&size=128$/);
  expect(problems).toEqual([]);
});

test('a browser without WebGPU gets an explanation', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('não tem WebGPU');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('fits the screen, and pinching zooms without painting', async ({ page, context }) => {
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Outros pincéis' }).tap();
    await page.getByRole('button', { name: 'Raspar' }).tap();
    await page.getByRole('button', { name: 'Pausa' }).tap();
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(1_000);
    const before = await value(page, 'population');
    const whole = await page.locator('#dish').screenshot();
    const cdp = await context.newCDPSession(page);
    const fingers = (gap: number) => [
      { x: 195 - gap, y: 240, id: 0 },
      { x: 195 + gap, y: 240, id: 1 },
    ];
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: { x: number; y: number; id: number }[],
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', fingers(30));
    for (const gap of [50, 80, 110, 140]) await touch('touchMove', fingers(gap));
    await touch('touchEnd', []);
    await page.waitForTimeout(1_000);
    expect(await value(page, 'population')).toBe(before);
    expect((await page.locator('#dish').screenshot()).equals(whole)).toBe(false);

    await page.touchscreen.tap(195, 240);
    await expect.poll(() => value(page, 'population')).toBeLessThan(before);
  });
});
