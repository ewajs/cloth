import { expect, expectEngineRunning, openTab, panel, panelProp, pick, test } from './fixtures';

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
  await expectEngineRunning(page, 'veil');
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await button('Babydoll').click();
  await openTab(page, 'Fabric');
  await button('Cotton').click();
  await expect(page).toHaveURL(/\?style=babydoll&fabric=cotton$/);
  await pick(page, 'Garment', 'Slip');
  await pick(page, 'Fabric', 'Satin');
  await expect(page).toHaveURL(/\/cloth\/$/);
});

test('switching garments offers only what each is made in, and comes back as it was', async ({
  page,
}) => {
  await page.goto('./?style=maxi&fabric=velvet');
  await expectEngineRunning(page, 'veil');
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await button('T-shirt').click();
  // Velvet isn't a tee fabric: the tee comes in its own first fabric, and its own styles.
  await expect(page).toHaveURL(/\?garment=tee$/);
  expect(await panelProp(page, 'garment')).toBe('tee');
  await openTab(page, 'Fabric');
  await expect(button('Jersey')).toBeVisible();
  await expect(button('Velvet')).toHaveCount(0);
  await openTab(page, 'Garment');
  await expect(button('Maxi')).toHaveCount(0);
  await expect(button('Oversized')).toBeVisible();
  await expectEngineRunning(page, 'veil');
  await button('Fitted').click();
  await pick(page, 'Fabric', 'Cotton');
  await expect(page).toHaveURL(/\?garment=tee&style=fitted&fabric=cotton$/);
  expect(await panelProp(page, 'teeStyle')).toBe('fitted');
  // Back to the nightgown: its style comes back, and its own default display (the tee was on its
  // default, the form), and cotton is a nightgown fabric too.
  await pick(page, 'Garment', 'Nightgown');
  await expect(page).toHaveURL(/\?style=maxi&fabric=cotton$/);
  await expectEngineRunning(page, 'veil');
  // A display the visitor picked carries over where the next garment hangs too; the tee comes
  // back fitted.
  await button('T-shirt').click();
  await expect(page).toHaveURL(/\?garment=tee&style=fitted&fabric=cotton$/);
  await button('Hanger').click();
  await expect(page).toHaveURL(/\?garment=tee&display=hanger&style=fitted&fabric=cotton$/);
  await expectEngineRunning(page, 'veil');
  await button('Shirt').click();
  // (Cotton is the shirt's first fabric, so the link leaves it out.)
  await expect(page).toHaveURL(/\?garment=shirt&display=hanger$/);
  await expectEngineRunning(page, 'veil');
});

test('unknown values in the URL fall back to defaults', async ({ page }) => {
  await page.goto('./?engine=physx&style=tutu');
  await expectEngineRunning(page, 'veil');
  expect(await panelProp(page, 'garmentStyle')).toBe('slip');
});

test('?debug shows the diagnostics overlay and stays in the URL', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await expect(page.locator('debug-overlay')).toContainText('WebGPU');
  await pick(page, 'Fabric', 'Lace');
  await expect(page).toHaveURL(/\?fabric=lace&debug$/);
});

test('any color: the picker sets a custom color, mirrored in the URL', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await openTab(page, 'Color');
  await panel(page).getByLabel('Any color').fill('#C45A3B');
  await expect(page).toHaveURL(/\?color=c45a3b$/);
  await expect(panel(page).locator('swatch-picker')).toContainText('#C45A3B');
  // A shared link brings it back, and a swatch takes over again.
  await page.goto('./?print=dots&color=c45a3b');
  await expectEngineRunning(page, 'veil');
  expect(await panelProp(page, 'color')).toBe('#c45a3b');
  await pick(page, 'Color', 'Sage');
  await expect(page).toHaveURL(/\?print=dots&color=sage$/);
});
