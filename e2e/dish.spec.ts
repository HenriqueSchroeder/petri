import { expect, type Page, test } from '@playwright/test';

const DISH = '/?size=128&seed=7';

const value = async (page: Page, id: string) =>
  Number((await page.locator(`#${id}`).innerText()).replace(/[.%]/g, '').replace(',', '.'));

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
  await page.getByRole('button', { name: 'Raspar' }).click();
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
  await page.getByRole('button', { name: 'Envenenar a placa inteira' }).click();
  await expect.poll(() => value(page, 'population')).toBeLessThan(before * 0.7);
});

test('the address identifies the dish on screen', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outra placa' }).click();
  await expect(page).not.toHaveURL(/seed=7$/);
  const seed = await page.locator('#seed').innerText();
  expect(new URL(page.url()).searchParams.get('seed')).toBe(seed);
  await page.getByRole('button', { name: 'Repetir esta' }).click();
  await expect(page.locator('#seed')).toHaveText(seed);
  await page.reload();
  await expect(page.locator('#seed')).toHaveText(seed);
});

test('each color mode explains itself', async ({ page }) => {
  await open(page);
  await expect(page.getByText('Não resiste ao veneno')).toBeHidden();
  await page.getByRole('button', { name: 'Resistência' }).click();
  await expect(page.getByText('Não resiste ao veneno')).toBeVisible();
  await page.getByRole('button', { name: 'Cérebro' }).click();
  await expect(page.locator('#reading').getByText('8 neurônios')).toBeVisible();
  expect(await value(page, 'neurons')).toBeGreaterThan(1);
});

test('the guide explains the project at two levels and does not steal the space key', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Entenda o projeto' }).click();
  const guide = page.getByRole('dialog');
  await expect(guide.getByText('Uma placa cheia de seres inventados')).toBeVisible();
  await expect(guide.getByText('compute shaders')).toBeHidden();
  await guide.getByRole('button', { name: 'Para quem é de TI' }).click();
  await expect(guide.getByText('compute shaders')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
});

for (const width of [1920, 1366, 1280, 1024, 390]) {
  test(`nothing overlaps or overflows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : Math.round(width * 0.5625) });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const boxes = await Promise.all(
      ['#bench header', '#reading', '#speeds'].map((selector) => page.locator(selector).boundingBox()),
    );
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        if (!a || !b) throw new Error('Missing overlay');
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
  });
}

test('space pauses and resumes, even right after clicking a button', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outra placa' }).click();
  const seed = await page.locator('#seed').innerText();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#seed')).toHaveText(seed);
});

test('the brush works from the keyboard', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await page.getByRole('button', { name: 'Raspar' }).click();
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
  const xray = page.locator('#xray');
  const dish = await page.locator('#dish').boundingBox();
  if (!dish) throw new Error('No dish');
  await page.mouse.click(dish.x + 4, dish.y + dish.height / 2);
  await expect(xray.locator('#xray-status')).toContainText('Não há célula viva');

  await page.locator('#dish').click();
  await expect(xray.locator('#xray-id')).toHaveText(/^Família \d+, geração [\d.]+, idade \d+ passos?$/);
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await expect(xray.locator('tbody tr')).toHaveCount(3);
  await expect(xray.locator('#xray-verdict')).not.toBeEmpty();
  await page.mouse.click(dish.x + 4, dish.y + dish.height / 2);
  await page.waitForTimeout(1000); // longer than one refresh of the panel
  await expect(xray.locator('#xray-status')).toContainText('ainda mostra a anterior');
  await page.locator('#dish').click();
  await expect(xray.locator('#xray-status')).toBeEmpty();
  await xray.locator('summary').focus();
  await page.keyboard.press('Space');
  await expect(xray.locator('#brain')).toBeVisible();
  await expect(xray.locator('#xray-neurons')).toHaveText(/^[1-8] neurônios? no meio$/);
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');

  const all = await page.locator('#dish').screenshot();
  await xray.getByRole('button', { name: 'Acender a família dela' }).click();
  await page.waitForTimeout(500);
  expect((await page.locator('#dish').screenshot()).equals(all)).toBe(false);

  await page.getByRole('button', { name: 'Rápida' }).click();
  await expect(xray.locator('#xray-status')).toContainText('morreu');
  await xray.getByRole('button', { name: 'Fechar' }).click();
  await expect(xray).toBeHidden();
  await expect(page.locator('#readings')).toBeVisible();
  expect(problems).toEqual([]);
});

test('closing the panel lets the dish run again', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Rápida' }).click(); // a software GPU draws few frames per second
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(300);
  await page.getByRole('button', { name: 'Examinar uma célula' }).click();
  await page.locator('#dish').click();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Fechar' }).press('Enter');
  await expect(page.locator('#dish')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'false');
});

test('the family tree lights a branch on the dish and starts over with a new dish', async ({ page }) => {
  const problems = await open(page);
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
  await page.getByRole('button', { name: 'Outra placa' }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByText('A árvore aparece quando')).toBeVisible();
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
