import { expect, type Page, test } from '@playwright/test';
import {
  ADVANCED,
  around,
  DISH,
  dishOf,
  examineOne,
  followToDaughter,
  open,
  pause,
  runTo,
  value,
  whiteRing,
} from './page';

const pressed = (page: Page, name: string) =>
  expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
const follow = (page: Page) => page.getByRole('button', { name: 'Acompanhar esta célula' });
const unfollow = (page: Page) => page.getByRole('button', { name: 'Parar de acompanhar' });
const picture = (page: Page) => page.locator('#brain').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

/** One spread of clones, where cells do not fight and most live for hundreds of steps. */
const CALM = '&mutation=0&resize=0';

async function followOne(page: Page, address: string) {
  const problems = await open(page, address);
  await runTo(page, 60);
  await page.getByRole('button', { name: 'Normal' }).click();
  await examineOne(page, around(await dishOf(page)));
  await pressed(page, 'Pausa');
  await follow(page).click();
  await expect(unfollow(page)).toHaveAttribute('aria-pressed', 'true');
  return problems;
}

test('following runs the dish slowly and keeps the panel and the diagram up to date', async ({ page }) => {
  const problems = await followOne(page, `${DISH}${CALM}`);
  await pressed(page, 'Lenta');
  await expect(page.locator('#brain')).toBeVisible();
  const [id, before] = [await page.locator('#xray-id').innerText(), await picture(page)];
  await expect(page.locator('#xray-id')).not.toHaveText(id);
  await expect.poll(async () => (await picture(page)) === before).toBe(false);
  await expect(unfollow(page)).toBeVisible();

  await page.keyboard.press('Space');
  await pressed(page, 'Pausa');
  await page.waitForTimeout(700);
  const paused = await page.locator('#xray-id').innerText();
  await page.waitForTimeout(700);
  await expect(page.locator('#xray-id')).toHaveText(paused);
  await expect(unfollow(page)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await pressed(page, 'Lenta');
  await expect(page.locator('#xray-id')).not.toHaveText(paused);

  await unfollow(page).press('Enter');
  await expect(follow(page)).toBeFocused();
  await pressed(page, 'Pausa');
  await page.getByRole('button', { name: 'Fechar' }).click();
  await pressed(page, 'Normal'); // the speed from before the panel
  expect(problems).toEqual([]);
});

test('another level, another cell, closing and a new dish all end the following', async ({ page }) => {
  const problems = await followOne(page, `${DISH}${CALM}`);
  await page.getByRole('button', { name: 'Avançado' }).click();
  await expect(follow(page)).toBeVisible();
  await pressed(page, 'Pausa');

  await follow(page).click();
  for (const { x, y } of around(await dishOf(page))) {
    await page.mouse.click(x, y); // an empty spot changes nothing
    await page.waitForTimeout(700);
    if (await follow(page).isVisible()) break;
    await pressed(page, 'Lenta');
  }
  await expect(follow(page)).toHaveAttribute('aria-disabled', 'false');
  await pressed(page, 'Pausa');

  await follow(page).click();
  await page.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.locator('#xray')).toBeHidden();
  await pressed(page, 'Normal');

  await examineOne(page, around(await dishOf(page)));
  await follow(page).click();
  // On a wide screen the panel covers this button, but the page still has other ways to start over.
  await page.locator('#panel-setup [data-dish=repeat]').evaluate((button: HTMLElement) => button.click());
  await expect(page.locator('#xray')).toBeHidden();
  await pressed(page, 'Normal');
  const step = await value(page, 'step');
  await expect.poll(() => value(page, 'step')).not.toBe(step);
  expect(problems).toEqual([]);
});

test('the view follows the cell without changing the zoom', async ({ page }) => {
  await followOne(page, `${DISH}${CALM}`);
  const { x, y, radius } = await dishOf(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -900);
  await expect(page.locator('#stage[data-zoomed]')).toHaveCount(1);
  await page.keyboard.press('Space');
  await pressed(page, 'Pausa');
  const ring = async () => (await whiteRing(page, { x, y }, radius * 1.3)).count; // almost up to the panel
  for (let drag = 0; drag < 4; drag++) {
    await page.mouse.move(x - radius, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + radius, y, { steps: 4 });
    await page.mouse.up({ button: 'right' });
  }
  expect(await ring()).toBeLessThan(20); // out of sight, and a paused dish does not fight the hand
  await page.keyboard.press('Space');
  await expect.poll(ring).toBeGreaterThan(20);
  await expect(page.locator('#stage[data-zoomed]')).toHaveCount(1);
});

test('scraping the cell off a paused dish ends the line', async ({ page }) => {
  await followOne(page, `${ADVANCED}${CALM}`);
  await pause(page);
  await page.locator('#tools').getByRole('button', { name: 'Raspar' }).click();
  await page.locator('#radius').fill('70');
  const { x, y } = await dishOf(page);
  for (const dx of [-0.5, 0, 0.5]) await page.mouse.click(x + dx * 200, y);
  await expect(page.locator('#xray-status')).toContainText('A linha acabou aqui');
  await expect(follow(page)).toHaveAttribute('aria-disabled', 'true');
  const state = await follow(page).evaluate((button: HTMLElement) => {
    button.click();
    return button.getAttribute('aria-pressed');
  });
  expect(state).toBe('false');
});

test('the line goes on with a daughter, and her brain can be compared with the first', async ({ page }) => {
  test.slow(); // many lines end at their first cell
  const problems = await open(page, `${DISH}&mutation=6`);
  await runTo(page, 200);
  await page.locator('#xray-announcement').evaluate((region) => {
    const heard: string[] = [];
    performance.now = () => 0; // no time passes, so no move of the line is worth another announcement
    Object.assign(window, { heard });
    new MutationObserver(() => heard.push(region.textContent ?? '')).observe(region, { childList: true });
  });
  await followToDaughter(page);
  await page.keyboard.press('Space');
  await expect(page.locator('#xray-line')).toContainText('a ficha passou para a filha mais nova');
  await page.waitForTimeout(700); // the panel catches up with the last step
  const signals = await picture(page);
  const compare = page.getByRole('button', { name: 'Comparar com a primeira da linha' });
  await compare.click();
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#difference')).toHaveText(/dos \d+ pesos em comum mud.+Na mesma situação/);
  await expect(page.locator('#brain-changes')).toBeVisible();
  const changes = await picture(page);
  expect(changes === signals).toBe(false);
  await compare.click();
  await expect(page.locator('#difference')).toBeEmpty();
  expect((await picture(page)) === signals).toBe(true);

  await page.getByRole('button', { name: 'Avançado' }).click();
  const list = page.getByLabel('Comparar com');
  expect(await list.locator('option').allInnerTexts()).toContainEqual(
    expect.stringMatching(/^1ª célula, geração \d+$/),
  );
  await list.selectOption({ index: 1 });
  await expect(page.locator('#difference')).toContainText('dos');

  const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  expect(heard.length).toBeGreaterThan(0);
  expect(heard.filter((text) => text.startsWith('A linha seguiu'))).toEqual([]);
  expect(problems).toEqual([]);
});
