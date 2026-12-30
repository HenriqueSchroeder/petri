import { expect, type Page, test } from '@playwright/test';
import { ADVANCED, around, DISH, dishOf, examineOne, open, pause, runTo, saveRun, value } from './page';

const zoomed = (page: Page) => page.locator('#stage[data-zoomed]');
/** The dish without the ring of the brush. */
const picture = async (page: Page) => {
  await page.locator('h1').hover();
  await page.waitForTimeout(500);
  return page.screenshot();
};
const violet = (page: Page) =>
  page.locator('#chart').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height) ?? { data: [] };
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if ((data[i + 2] ?? 0) > 200 && (data[i] ?? 0) > 150 && (data[i + 1] ?? 0) < 150) count++;
    }
    return count;
  });

test('clicks beside the glass do nothing, and a brush that reaches it counts', async ({ page }) => {
  await open(page, ADVANCED);
  const { x, y, radius } = await dishOf(page);
  const beside = { x: x - radius * 1.5, y };
  await page.mouse.click(beside.x, beside.y);
  await page.waitForTimeout(500);
  await expect(page.locator('#xray')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true');

  await page.locator('#tools').getByRole('button', { name: 'Veneno' }).click();
  await page.locator('#radius').fill('10');
  await page.mouse.click(beside.x, beside.y);
  await page.waitForTimeout(500);
  await expect(page.locator('#link-note')).not.toContainText('pinceladas, que');
  await page.locator('#radius').fill('70');
  await page.mouse.click(beside.x, beside.y);
  await expect(page.locator('#link-note')).toContainText('pinceladas, que');
});

test('the wheel, the keys and the right button move the view', async ({ page }) => {
  await open(page);
  await runTo(page, 60);
  await pause(page);
  const { x, y } = await dishOf(page);
  await expect(zoomed(page)).toHaveCount(0);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -800);
  await expect(zoomed(page)).toHaveCount(1);
  const before = await picture(page);
  const drag = async (dx: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + dx, y, { steps: 4 });
    await page.mouse.up({ button: 'right' });
  };
  await drag(60);
  expect((await picture(page)).equals(before)).toBe(false);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 4_000);
  await expect(zoomed(page)).toHaveCount(0);

  await page.locator('#dish').focus();
  await page.keyboard.press('+');
  await expect(zoomed(page)).toHaveCount(1);
  await page.keyboard.press('-');
  await expect(zoomed(page)).toHaveCount(0);
});

test('a dose poured by hand reaches the address, and a new dish forgets everything', async ({ page }) => {
  await open(page, ADVANCED);
  await runTo(page, 60);
  await page.getByRole('button', { name: 'Envenenar a placa' }).click();
  await expect(page).toHaveURL(/doses=\d+x0\.6&/);
  await expect(page.locator('#link')).toHaveValue(page.url());
  await expect(page.locator('#link-note')).toContainText('recomeça sem as doses soltas à mão');
  await runTo(page, 210);
  await pause(page);
  const before = await saveRun(page);
  expect(before.poured).toHaveLength(1);
  expect(before.samples.length).toBeGreaterThan(3);
  await expect.poll(() => violet(page)).toBeGreaterThan(20);
  const { x, y } = await dishOf(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -800);
  await expect(zoomed(page)).toHaveCount(1);

  await page.getByRole('tab', { name: 'Montar' }).click();
  await page.getByRole('button', { name: 'Repetir esta' }).click();
  await expect(zoomed(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/doses/);
  await expect.poll(() => value(page, 'step')).toBe(0);
  await page.getByRole('tab', { name: 'Medir' }).click();
  await expect(page.getByRole('button', { name: 'Baixar JSON' })).toBeDisabled(); // nothing measured yet
  await runTo(page, before.poured[0].step + 20); // where the old mark would show
  await pause(page);
  const after = await saveRun(page);
  expect(after).toMatchObject({ poured: [], brushed: false });
  const last = await value(page, 'step');
  expect(after.samples.map(({ step }: { step: number }) => step)).toEqual(
    Array.from({ length: Math.floor(last / 50) }, (_, i) => 50 * (i + 1)),
  );
  expect(await violet(page)).toBe(0);
});

test('the cell under the pointer is the one that gets examined', async ({ page }) => {
  await open(page, ADVANCED);
  await runTo(page, 120);
  await pause(page);
  const click = await examineOne(page, around(await dishOf(page)));
  const mark = await whiteRing(page, click, 40);
  expect(Math.hypot(mark.x - click.x, mark.y - click.y)).toBeLessThan(8);
});

test('a cell examined while zoomed stays in sight beside the panel', async ({ page }) => {
  await open(page);
  await runTo(page, 120);
  await pause(page);
  const { x, y } = await dishOf(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -900);
  await expect(zoomed(page)).toHaveCount(1);
  // Where the panel will open.
  await examineOne(
    page,
    [-120, -60, 0, 60, 120, 180].map((dy) => ({ x: 290, y: y + dy })),
  );
  await expect(zoomed(page)).toHaveCount(1);
  await page.waitForTimeout(500);
  const frame = await dishOf(page);
  const mark = await whiteRing(page, frame, frame.radius * 1.2);
  expect(mark.count).toBeGreaterThan(20);
});

/** The middle of the white ring near a point. */
async function whiteRing(page: Page, near: { x: number; y: number }, reach: number) {
  await page.locator('h1').first().hover({ force: true });
  await page.waitForTimeout(500);
  const clip = { x: near.x - reach, y: near.y - reach, width: reach * 2, height: reach * 2 };
  const shot = (await page.screenshot({ clip })).toString('base64');
  const found = await page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
    if (!g) throw new Error('No 2D context');
    g.drawImage(image, 0, 0);
    const { data: rgba, width } = g.getImageData(0, 0, image.width, image.height);
    const sum = { x: 0, y: 0, count: 0 };
    for (let i = 0; i < rgba.length; i += 4) {
      if (Math.min(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0) < 235) continue;
      sum.x += (i / 4) % width;
      sum.y += Math.floor(i / 4 / width);
      sum.count++;
    }
    return sum;
  }, shot);
  const { count } = found;
  return { x: clip.x + found.x / count, y: clip.y + found.y / count, count };
}

test('another dish is a fresh one in the simple level and keeps the experiment in the advanced one', async ({
  page,
}) => {
  await open(page, `${DISH}&light=1.5&doses=5000x0.1`);
  await expect(page.locator('#custom')).toContainText('doses agendadas e regras alteradas');
  await page.getByRole('button', { name: 'Avançado' }).click();
  await page.getByRole('button', { name: 'Sortear outra' }).click();
  await expect(page).toHaveURL(/light=1\.5&doses=5000x0\.1/);
  await page.getByRole('button', { name: 'Simples' }).click();
  await page.getByRole('button', { name: 'Outra placa' }).click();
  await expect(page).toHaveURL(/\?seed=\d+&size=128$/);
  await expect(page.locator('#custom')).toBeHidden();
});

test('the default rules are one click away', async ({ page }) => {
  await open(page, `${ADVANCED}&light=1.5&doses=5000x0.1`);
  await page.getByRole('button', { name: 'Voltar às regras padrão' }).click();
  await expect(page.locator('#setup-status')).toHaveText('2 mudanças esperam a próxima placa.');
  await page.getByRole('button', { name: 'Começar placa nova' }).click();
  await expect(page).toHaveURL(/\?seed=7&size=128&nivel=avancado$/);
});

test('an address with bad values says which ones were ignored', async ({ page }) => {
  await open(page, '/?size=128&seed=7&light=9&doses=1x1,x');
  const notice = page.locator('#notice');
  await expect(notice).toContainText('luz, doses de veneno');
  await notice.getByRole('button', { name: 'Fechar' }).click();
  await expect(notice).toBeHidden();
  await open(page);
  await expect(notice).toBeHidden();
});
