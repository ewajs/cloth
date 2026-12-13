import { expect, expectEngineRunning, panelProp, test, type Page } from './fixtures';

/**
 * NeDO too slow on a device switches to Jolt on its own when it was the automatic choice, and is
 * only offered the switch when the visitor asked for it (src/slowEngine.ts). `?debug&frameDelay=120`
 * holds every NeDO frame 120 ms (about 7 fps), like Chrome on Linux (docs/verification.md).
 */
const SLOW = 'debug&frameDelay=120';
/** localStorage key of the remembered slowness (SLOW_RECORD_KEY). */
const RECORD_KEY = 'cloth.nedo-slow';
/** Warm-up (3 s) + three slow seconds + loading, with room for a busy machine. */
const SWITCH_TIMEOUT = 30_000;

test.use({ allowConsole: [/\[engine\] NeDO runs at \d+ fps here/] });

function notice(page: Page) {
  return page.locator('stage-overlay .notice');
}

function record(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), RECORD_KEY);
}

test('the automatic NeDO, too slow, switches to Jolt, says why, and later visits start on Jolt', async ({
  page,
}) => {
  test.slow();
  await page.goto(`./?${SLOW}`);
  await expect.poll(() => panelProp(page, 'engineId')).toBe('nedo');
  await expect(notice(page)).toContainText(
    /NeDO ran at \d+ fps on this device, so we switched to Jolt\./,
    {
      timeout: SWITCH_TIMEOUT,
    },
  );
  await expectEngineRunning(page, 'jolt');
  await expect(page).toHaveURL(/engine=jolt/);
  expect(JSON.parse((await record(page))!)).toMatchObject({
    ua: await page.evaluate(() => navigator.userAgent),
  });

  // A new visit with no engine asked for starts on Jolt directly, without a message.
  await page.goto('./?debug');
  await expectEngineRunning(page, 'jolt');
  await expect(notice(page)).toHaveCount(0);
});

test('"Try NeDO anyway" goes back to NeDO, forgets, and then only offers the switch', async ({
  page,
}) => {
  test.slow();
  await page.goto(`./?${SLOW}`);
  const tryNedo = notice(page).getByRole('button', { name: 'Try NeDO anyway' });
  await expect(tryNedo).toBeVisible({ timeout: SWITCH_TIMEOUT });
  await expectEngineRunning(page, 'jolt');
  await tryNedo.click();
  await expectEngineRunning(page, 'nedo');
  await expect(page).toHaveURL(/engine=nedo/);
  expect(await record(page)).toBeNull();
  await expect(notice(page)).toHaveCount(0);

  // Asked for by name now: still slow, so the switch is offered, not made.
  const switchToJolt = notice(page).getByRole('button', { name: 'Switch to Jolt' });
  await expect(switchToJolt).toBeVisible({ timeout: SWITCH_TIMEOUT });
  await expect(notice(page)).toContainText(/NeDO is running at \d+ fps on this device\./);
  expect(await panelProp(page, 'engineId')).toBe('nedo');
  await switchToJolt.click();
  await expectEngineRunning(page, 'jolt');
  await expect(notice(page)).toHaveCount(0);
});

test('a link asking for NeDO keeps it, offers Jolt, and the offer can be closed', async ({
  page,
}) => {
  test.slow();
  await page.goto(`./?engine=nedo&${SLOW}`);
  await expect(notice(page)).toContainText(/NeDO is running at \d+ fps on this device\./, {
    timeout: SWITCH_TIMEOUT,
  });
  expect(await panelProp(page, 'engineId')).toBe('nedo');
  await expect(page).toHaveURL(/engine=nedo/);
  expect(await record(page)).toBeNull();
  await notice(page).getByRole('button', { name: 'Close' }).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await panelProp(page, 'engineId')).toBe('nedo');
});

test('a fast NeDO is left alone', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'nedo');
  await page.waitForTimeout(8000);
  expect(await panelProp(page, 'engineId')).toBe('nedo');
  await expect(notice(page)).toHaveCount(0);
  expect(await record(page)).toBeNull();
});
