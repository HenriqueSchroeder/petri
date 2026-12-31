import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

export const DISH = '/?size=128&seed=7';
export const ADVANCED = `${DISH}&nivel=avancado`;

export const value = async (page: Page, name: string) =>
  Number((await page.locator(`[data-measure=${name}]`).first().innerText()).replace(/[.%]/g, '').replace(',', '.'));
export const brush = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Outros pincéis' }).click();
  await page.getByRole('button', { name }).click();
};

export async function open(page: Page, address = DISH) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(address);
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(0);
  return problems;
}

export async function save(page: Page, button: string) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await waiting;
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
}

/** What the page would hand to a researcher right now. */
export async function saveRun(page: Page) {
  await page.getByRole('tab', { name: 'Medir' }).click();
  return JSON.parse((await save(page, 'Baixar JSON')).text);
}

/** Fast, since a software GPU may draw only a few frames per second. */
export async function runTo(page: Page, step: number) {
  await page.getByRole('button', { name: 'Rápida' }).click();
  await expect.poll(() => value(page, 'step')).toBeGreaterThan(step);
}

export async function pause(page: Page) {
  await page.getByRole('button', { name: 'Pausa' }).click();
  await steady(page, '[data-measure=step]');
}

/** Waits until a text stops changing, and returns it. A slow machine may still be finishing the last frame. */
export async function steady(page: Page, selector: string): Promise<string> {
  const read = async () => (await page.locator(selector).first().textContent()) ?? '';
  let last = await read();
  let same = 0;
  await expect
    .poll(
      async () => {
        const now = await read();
        same = now === last ? same + 1 : 0;
        last = now;
        return same;
      },
      { intervals: [500] },
    )
    .toBeGreaterThanOrEqual(3);
  return last;
}

type Spot = { x: number; y: number };

/** Clicks the spots in turn until one has a living cell. */
export async function examineOne(page: Page, spots: Spot[]): Promise<Spot> {
  for (const spot of spots) {
    await page.locator('#xray-status').evaluate((status) => {
      status.textContent = 'waiting';
    });
    await page.mouse.click(spot.x, spot.y);
    await expect(page.locator('#xray-status')).not.toHaveText('waiting');
    if ((await page.locator('#xray-status').innerText()) === '') return spot;
    // Left open, the panel could cover the next spot. Closing it moves the dish back.
    await page.getByRole('button', { name: 'Fechar' }).click();
    await page.waitForTimeout(500);
  }
  throw new Error('No living cell in any of the spots');
}

/** The part of the canvas where the whole dish fits. `radius` is close to the one of the glass. */
export async function dishOf(page: Page) {
  const box = (await page.locator('#frame').boundingBox()) ?? (await page.locator('#dish').boundingBox());
  if (!box) throw new Error('No dish');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, radius: Math.min(box.width, box.height) * 0.41 };
}

export const around = ({ x, y, radius }: Spot & { radius: number }): Spot[] =>
  [0.5, 0.3, 0.7, 0].flatMap((share) =>
    [0.8, 2.4, 4, 5.5].map((angle) => ({
      x: x + Math.cos(angle) * radius * share,
      y: y - Math.sin(angle) * radius * share,
    })),
  );

/** Follows one cell after another, fast, until a line goes past its first cell. Many end there. Leaves it running. */
export async function followToDaughter(page: Page) {
  const status = page.locator('#xray-status');
  const line = page.locator('#xray-line');
  const close = page.getByRole('button', { name: 'Fechar' });
  for (let tried = 0; tried < 16; ) {
    if (await close.isVisible()) await close.click(); // the open panel moves the dish
    await page.waitForTimeout(500);
    const spots = around(await dishOf(page)).slice(tried);
    tried += spots.indexOf(await examineOne(page, spots)) + 1;
    await page.getByRole('button', { name: 'Acompanhar esta célula' }).click();
    // A narrow window hides this button behind the panel.
    await page.locator('#speeds button', { hasText: 'Rápida' }).dispatchEvent('click');
    await expect(status.or(line).filter({ hasText: /A linha acabou aqui|\dª célula da linha/ })).toBeVisible();
    if ((await status.innerText()) === '') return;
  }
  throw new Error('No line went past its first cell');
}

/** The middle of the white ring near a point. */
export async function whiteRing(page: Page, near: { x: number; y: number }, reach: number) {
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
