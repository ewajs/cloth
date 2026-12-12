import { readFile } from 'node:fs/promises';
import { expect, expectEngineRunning, panel, test } from './fixtures';

test('Save photo downloads a picture of the garment, named after the setup', async ({ page }) => {
  await page.goto('./?display=form&style=maxi&color=wine');
  await expectEngineRunning(page, 'nedo');
  const downloading = page.waitForEvent('download');
  await panel(page).getByRole('button', { name: 'Save photo' }).click();
  const photo = await downloading;
  expect(photo.suggestedFilename()).toBe('nightgown-maxi-satin-wine.png');
  const bytes = await readFile(await photo.path());
  expect([...bytes.subarray(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG');
  // A rendered studio at photo resolution, not an empty canvas (which compresses to ~1 kB).
  expect(bytes.length).toBeGreaterThan(100_000);
});

test('Copy link puts this exact setup on the clipboard and says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./?engine=jolt&display=form&style=chemise&fabric=trim');
  await expectEngineRunning(page, 'jolt');
  await panel(page).getByRole('button', { name: 'Copy link' }).click();
  await expect(panel(page).getByRole('button', { name: 'Link copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(page.url());
  expect(copied).toContain('style=chemise');
  await expect(panel(page).getByRole('button', { name: 'Copy link' })).toBeVisible();
});
