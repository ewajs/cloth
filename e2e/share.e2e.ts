import { readFile } from 'node:fs/promises';
import {
  card,
  closeCards,
  expect,
  expectEngineRunning,
  openMenu,
  openShare,
  panel,
  test,
  topBar,
} from './fixtures';

test('Save photo downloads a picture of the garment, named after the setup', async ({ page }) => {
  await page.goto('./?display=form&style=maxi&color=wine');
  await expectEngineRunning(page, 'veil');
  const downloading = page.waitForEvent('download');
  await openShare(page);
  await card(page, 'share').getByRole('button', { name: 'Save photo' }).click();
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
  await openShare(page);
  await card(page, 'share').getByRole('button', { name: 'Copy link' }).click();
  await expect(card(page, 'share').getByRole('button', { name: 'Link copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(page.url());
  expect(copied).toContain('style=chemise');
  await expect(card(page, 'share').getByRole('button', { name: 'Copy link' })).toBeVisible();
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
    const copy = card(page, 'share').getByRole('button', { name: 'Copy link' });
    await openShare(page);
    await copy.click();
    await expect(
      card(page, 'share').getByRole('button', { name: "Couldn't copy the link" }),
    ).toBeVisible();
    await expect(copy).toBeVisible(); // back to normal after a moment
  });
});

test('Record clip downloads a looping video of the garment', async ({ page }) => {
  test.slow(); // The clip itself takes 8 s.
  await page.goto('./?display=form&print=dots&color=sage');
  await expectEngineRunning(page, 'veil');
  const downloading = page.waitForEvent('download', { timeout: 30_000 });
  const record = card(page, 'share').getByRole('button', { name: 'Record clip' });
  await openShare(page);
  await record.click();
  // The card closes, and its button counts down in its place.
  await expect(card(page, 'share')).toBeHidden();
  const light = topBar(page).getByRole('button', { name: /^Share\. Recording… \d s$/ });
  await expect(light).toBeVisible();
  // The clip owns the camera: what would move it or swap the stage is off until it ends.
  const hanger = panel(page).getByRole('button', { name: 'Hanger', exact: true });
  await expect(hanger).toBeDisabled();
  await openMenu(page);
  await expect(card(page, 'menu').getByRole('radio', { name: /Jolt/ })).toBeDisabled();
  await expect(card(page, 'menu').getByRole('button', { name: 'Compare engines' })).toBeDisabled();
  await closeCards(page);
  const clip = await downloading;
  expect(clip.suggestedFilename()).toMatch(/^nightgown-slip-satin-dots-sage\.(mp4|webm)$/);
  // Eight seconds of a rendered studio, not a few empty frames.
  expect((await readFile(await clip.path())).length).toBeGreaterThan(500_000);
  await expect(light).toBeHidden();
  await openShare(page);
  await expect(record).toBeVisible();
  await expect(hanger).toBeEnabled();
});
