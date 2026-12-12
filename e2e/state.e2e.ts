import { expect, expectEngineRunning, panel, panelProp, test } from './fixtures';

test('a shared link opens that exact setup', async ({ page }) => {
  await page.goto('./?engine=jolt&display=form&style=long-v&fabric=lace&color=blush');
  await expectEngineRunning(page, 'jolt');
  expect(await panelProp(page, 'displayId')).toBe('form');
  expect(await panelProp(page, 'garmentStyle')).toBe('long-v');
  expect(await panelProp(page, 'fabric')).toBe('lace');
  expect(await panelProp(page, 'color')).toBe('blush');
});

test('picking options updates the URL, leaving defaults out', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await button('Babydoll').click();
  await button('Cotton').click();
  await expect(page).toHaveURL(/\?style=babydoll&fabric=cotton$/);
  await button('Slip').click();
  await button('Satin').click();
  await expect(page).toHaveURL(/\/cloth\/$/);
});

test('unknown values in the URL fall back to defaults', async ({ page }) => {
  await page.goto('./?engine=physx&style=tutu');
  await expectEngineRunning(page, 'nedo');
  expect(await panelProp(page, 'garmentStyle')).toBe('slip');
});

test('?debug shows the diagnostics overlay and stays in the URL', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'nedo');
  await expect(page.locator('debug-overlay')).toContainText('WebGPU');
  await panel(page).getByRole('button', { name: 'Lace', exact: true }).click();
  await expect(page).toHaveURL(/\?fabric=lace&debug$/);
});

test('any color: the picker sets a custom color, mirrored in the URL', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  await panel(page).getByLabel('Any color').fill('#C45A3B');
  await expect(page).toHaveURL(/\?color=c45a3b$/);
  await expect(panel(page).locator('swatch-picker')).toContainText('#C45A3B');
  // A shared link brings it back, and a swatch takes over again.
  await page.goto('./?fabric=dots&color=c45a3b');
  await expectEngineRunning(page, 'nedo');
  expect(await panelProp(page, 'color')).toBe('#c45a3b');
  await panel(page).getByRole('button', { name: 'Sage', exact: true }).click();
  await expect(page).toHaveURL(/\?fabric=dots&color=sage$/);
});
