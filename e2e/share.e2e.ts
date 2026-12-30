import { readFile } from 'node:fs/promises';
import { closeSettings, expect, expectEngineRunning, openSettings, panel, test } from './fixtures';

test('Save photo downloads a picture of the garment, named after the setup', async ({ page }) => {
  await page.goto('./?display=form&style=maxi&color=wine');
  await expectEngineRunning(page, 'veil');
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

test.describe(() => {
  // The refusal is logged as an error on purpose.
  test.use({ allowConsole: [/could not copy the link/] });

  test('Copy link says so when the browser refuses to copy', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () =>
        Promise.reject(new DOMException('denied', 'NotAllowedError'));
      document.execCommand = () => false;
    });
    await page.goto('./');
    await expectEngineRunning(page, 'veil');
    const copy = panel(page).getByRole('button', { name: 'Copy link' });
    await copy.click();
    await expect(panel(page).getByRole('button', { name: "Couldn't copy the link" })).toBeVisible();
    await expect(copy).toBeVisible(); // back to normal after a moment
  });
});

test('Record clip downloads a looping video of the garment', async ({ page }) => {
  test.slow(); // The clip itself takes 8 s.
  await page.goto('./?display=form&print=dots&color=sage');
  await expectEngineRunning(page, 'veil');
  const downloading = page.waitForEvent('download', { timeout: 30_000 });
  const record = panel(page).getByRole('button', { name: 'Record clip' });
  await record.click();
  await expect(panel(page).getByRole('button', { name: /Recording… \d s/ })).toBeVisible();
  // The clip owns the camera: what would move it or swap the stage is off until it ends.
  const hanger = panel(page).getByRole('button', { name: 'Hanger', exact: true });
  await expect(hanger).toBeDisabled();
  await openSettings(page);
  await expect(panel(page).getByRole('radio', { name: /Jolt/ })).toBeDisabled();
  await expect(panel(page).getByRole('button', { name: 'Compare side by side' })).toBeDisabled();
  await closeSettings(page);
  const clip = await downloading;
  expect(clip.suggestedFilename()).toMatch(/^nightgown-slip-satin-dots-sage\.(mp4|webm)$/);
  // Eight seconds of a rendered studio, not a few empty frames.
  expect((await readFile(await clip.path())).length).toBeGreaterThan(500_000);
  await expect(record).toBeVisible();
  await expect(hanger).toBeEnabled();
});
