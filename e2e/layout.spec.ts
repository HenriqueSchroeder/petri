import { expect, type Page, test } from '@playwright/test';
import { ADVANCED, around, DISH, dishOf, examineOne, open, pause, runTo } from './page';

/** Scrolls to every control in turn, and names the ones that stay cut off or under something else. */
const unreachable = (page: Page) =>
  page.evaluate(() => {
    const controls = document.querySelectorAll<HTMLElement>(
      'main :is(button, input), #bench :is(button, input, select)',
    );
    return [...controls]
      .filter((control) => control.checkVisibility({ visibilityProperty: true }))
      .filter((control) => {
        control.scrollIntoView({ block: 'center' });
        const { left, right, top, bottom, x, y, width, height } = control.getBoundingClientRect();
        const inside = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
        return !inside || !control.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })
      .map((control) => control.id || control.textContent);
  });

for (const [width, height] of [
  [844, 390],
  [768, 1024],
  [390, 844],
  [1024, 600],
] as const) {
  for (const address of [DISH, ADVANCED]) {
    test(`every control can be used at ${width}x${height}${address.slice(DISH.length)}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, address);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const glass = await page.evaluate(() => {
        const sizes = ['dish', 'frame'].map((id) => document.getElementById(id)?.getBoundingClientRect());
        const box = sizes.findLast((size) => size && size.width > 0);
        return box ? Math.min(box.width, box.height) * (132 / 154) : 0; // the glass and its margin, for 128 squares
      });
      expect(glass).toBeGreaterThanOrEqual(200);
      const more = page.getByRole('button', { name: 'Outros pincéis' });
      if (await more.isVisible()) await more.click();
      expect(await unreachable(page)).toEqual([]);
    });
  }
}

test('the tools stay on one line at 1366x768', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, ADVANCED);
  const tops = await page
    .locator('#tools button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
});

test('the network diagram fits the panel', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 720 });
    await open(page, ADVANCED);
    await page.getByRole('tab', { name: 'Método' }).click();
    const { scrollWidth, clientWidth } = await page
      .locator('pre')
      .evaluate(({ scrollWidth, clientWidth }) => ({ scrollWidth, clientWidth }));
    expect(scrollWidth, `${width}px`).toBeLessThanOrEqual(clientWidth);
  }
});

test('the guide leaves the focus on the method tab', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Entenda' }).click();
  await page.getByRole('button', { name: 'Ver a parte técnica' }).press('Enter');
  await expect(page.getByRole('tab', { name: 'Método' })).toBeFocused();
});

for (const [width, height] of [
  [1280, 720],
  [844, 390],
] as const) {
  test(`nothing hidden by the cell panel takes the focus at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, ADVANCED);
    await runTo(page, 120);
    await pause(page);
    await examineOne(page, around(await dishOf(page)));
    const covered = await page.evaluate(() => {
      const found = [];
      for (const control of document.querySelectorAll<HTMLElement>('main button, #bench :is(button, input, select)')) {
        control.focus();
        if (document.activeElement !== control) continue;
        const { x, y, width, height } = control.getBoundingClientRect();
        const top = document.elementFromPoint(x + width / 2, y + height / 2);
        if (top?.closest('#xray')) found.push(control.textContent || control.id);
      }
      return found;
    });
    expect(covered).toEqual([]);
  });
}
