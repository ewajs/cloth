import { maxPenetration } from './cloth';
import {
  card,
  expect,
  expectEngineRunning,
  openMenu,
  openTab,
  panel,
  panelProp,
  pick,
  test,
  type Page,
} from './fixtures';

test('try it on: measurements shape the form, pick the size that fits, and can be undone', async ({
  page,
}) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await pick(page, 'Size', 'Try it on your measurements');

  const dialog = page.getByRole('dialog', { name: 'Try it on' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('spinbutton', { name: /Bust/ }).fill('95');
  await dialog.getByRole('spinbutton', { name: /Waist/ }).fill('76');
  await dialog.getByRole('spinbutton', { name: /Hips/ }).fill('100');
  await expect(dialog).toContainText('Your size: L');
  await dialog.getByRole('button', { name: 'Try it on' }).click();
  await expect(dialog).toBeHidden();
  // Keyboard focus comes back to the button that opened the dialog, now "Change".
  await expect(panel(page).getByRole('button', { name: 'Change your measurements' })).toBeFocused();

  // The dress form, shaped to the body, in the size that fits.
  await expect(page).toHaveURL(/display=form&size=l&body=95-76-100/);
  await expectEngineRunning(page, 'veil');
  await expect(panel(page)).toContainText('On your measurements: 95 · 76 · 100 cm.');
  const size = (label: string) => panel(page).getByRole('button', { name: label, exact: true });
  for (const small of ['XS', 'S', 'M']) await expect(size(small)).toBeDisabled();
  // Why, in view and as the chips' description (not only a tooltip).
  await expect(panel(page).getByText('Too small for your measurements')).toBeVisible();
  await expect(size('S')).toHaveAccessibleDescription('Too small for your measurements');
  // A larger size is fine: it hangs looser.
  await size('XL').click();
  await expect(page).toHaveURL(/size=xl&body=95-76-100/);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);

  await panel(page).getByRole('button', { name: 'Use the standard form' }).click();
  await expect(page).not.toHaveURL(/body=/);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);
  await expect(size('S')).toBeEnabled();
  // The link went away with the measurements; focus moved to "Try it on", not to the page.
  await expect(
    panel(page).getByRole('button', { name: 'Try it on your measurements' }),
  ).toBeFocused();
  await expect(panel(page).getByText('Too small for your measurements')).toBeHidden();
});

test('a shared try-on link opens on that body, and the dialog starts from it', async ({ page }) => {
  await page.goto('./?display=form&size=m&body=88-70-96');
  await expectEngineRunning(page, 'veil');
  await openTab(page, 'Size');
  await panel(page).getByRole('button', { name: 'Change' }).click();
  const dialog = page.getByRole('dialog', { name: 'Try it on' });
  await expect(dialog.getByRole('spinbutton', { name: /Waist/ })).toHaveValue('70');
  await expect(dialog).toContainText('Your size: M');
});

/** Share of the stage's middle that is the fit map's snug red (ivory satin has none). */
async function snugShare(page: Page): Promise<number> {
  const box = page.viewportSize()!;
  const png = await page.screenshot({
    clip: {
      x: box.width * 0.3,
      y: box.height * 0.15,
      width: box.width * 0.25,
      height: box.height * 0.6,
    },
  });
  return page.evaluate(
    async (bytes) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      let red = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] - data[i + 1] > 70) red++;
      return red / (data.length / 4);
    },
    [...png],
  );
}

test('the fit map colors the garment on the dress form, and goes off with it', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const fit = panel(page).getByRole('button', { name: 'Fit map' });
  await openTab(page, 'Size');
  await expect(fit).toHaveAttribute('aria-pressed', 'false');
  expect(await snugShare(page)).toBeLessThan(0.01);

  // From the hanger, the fit map brings the dress form.
  await fit.click();
  await expect(page).toHaveURL(/display=form.*&fit/);
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page)).toContainText('Snug');
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);
  await expect.poll(() => snugShare(page), { timeout: 10_000 }).toBeGreaterThan(0.05);

  // Picking a print asks to see it, so the fit map makes way; it comes back with one click.
  await pick(page, 'Fabric', 'Dots');
  await openTab(page, 'Size');
  await expect(fit).toHaveAttribute('aria-pressed', 'false');
  await expect(page).not.toHaveURL(/fit/);
  await fit.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');

  // Back on the hanger there is no body to measure against.
  await pick(page, 'Garment', 'Hanger');
  await expect(page).not.toHaveURL(/fit/);
  await openTab(page, 'Size');
  await expect(fit).toHaveAttribute('aria-pressed', 'false');
});

test('a shared fit map link opens with the map on, on Jolt too', async ({ page }) => {
  await page.goto('./?engine=jolt&display=form&fit');
  await expectEngineRunning(page, 'jolt');
  await openTab(page, 'Size');
  await expect(panel(page).getByRole('button', { name: 'Fit map' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => snugShare(page), { timeout: 10_000 }).toBeGreaterThan(0.05);
});

/** The twin's cloth, when comparing sizes (`window.cloth` appears once the page has started). */
const twinPositions = (page: Page) => page.evaluate(() => window.cloth?.twinPositions() ?? null);

test('compare sizes: the next size stands beside the picked one, on the same engine', async ({
  page,
}) => {
  await page.goto('./?display=form&debug');
  await expectEngineRunning(page, 'veil');
  await pick(page, 'Size', 'Compare with M');
  await expect(page).toHaveURL(/[?&]compare=sizes/);
  await expect(page.locator('stage-overlay .tag')).toHaveText(['Size S', 'Size M'], {
    timeout: 20_000,
  });
  // One engine for both: no second stage, and the twin is a real cloth beside the first.
  expect(await page.evaluate(() => window.cloth!.partnerEngineId())).toBeNull();
  await expect.poll(() => twinPositions(page), { timeout: 10_000 }).not.toBeNull();
  await page.waitForTimeout(4000);
  const twin = (await twinPositions(page))!;
  const colliders = await page.evaluate(() => window.cloth!.colliders());
  expect(twin.every(Number.isFinite)).toBe(true);
  expect(maxPenetration(twin, colliders), 'twin inside its form (m)').toBeLessThan(0.01);
  const meanX = twin.filter((_, i) => i % 3 === 0).reduce((a, x) => a + x, 0) / (twin.length / 3);
  expect(meanX).toBeGreaterThan(0.9);

  // A new size moves both: M beside L.
  await panel(page).getByRole('button', { name: 'M', exact: true }).click();
  await expect(page.locator('stage-overlay .tag')).toHaveText(['Size M', 'Size L'], {
    timeout: 20_000,
  });

  // Comparing engines instead takes the twin away; then off altogether.
  await openMenu(page);
  await card(page, 'menu').getByRole('button', { name: 'Compare engines' }).click();
  await expect(page.locator('stage-overlay .tag')).toHaveText(['Veil', 'NeDO'], {
    timeout: 20_000,
  });
  expect(await twinPositions(page)).toBeNull();
  await card(page, 'menu').getByRole('button', { name: 'Compare engines' }).click();
  await expect(page.locator('stage-overlay .tag')).toHaveCount(0);
  await expect(page).not.toHaveURL(/compare/);
});

test('a compare-sizes link on Jolt opens both sizes', async ({ page }) => {
  await page.goto('./?engine=jolt&display=form&size=xl&compare=sizes&debug');
  await expectEngineRunning(page, 'jolt');
  await expect(page.locator('stage-overlay .tag')).toHaveText(['Size XL', 'Size L'], {
    timeout: 20_000,
  });
  await expect.poll(() => twinPositions(page), { timeout: 10_000 }).not.toBeNull();
});

test('when no other size fits, Compare sizes says why in view', async ({ page }) => {
  await page.goto('./?engine=jolt&display=form&size=xl&body=104-80-112');
  await expectEngineRunning(page, 'jolt');
  const compare = panel(page).getByRole('button', { name: 'Compare sizes' });
  await openTab(page, 'Size');
  await expect(compare).toBeDisabled();
  await expect(compare).toHaveAccessibleDescription('No other size fits these measurements');
  await expect(panel(page).getByText('No other size fits these measurements')).toBeVisible();
});
