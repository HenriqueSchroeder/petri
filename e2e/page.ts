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
  await page.waitForTimeout(700); // the numbers catch up with the last step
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
    // Left open, the panel could cover the next spot.
    await page.getByRole('button', { name: 'Fechar' }).click();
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
