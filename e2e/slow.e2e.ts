import { expect, expectEngineRunning, panelProp, test, type Page } from './fixtures';

/**
 * The default engine (Veil) too slow on a device switches to Jolt on its own when it was the
 * automatic choice, and any engine is only offered the switch when the visitor asked for it
 * (src/slowEngine.ts). `?debug&frameDelay=120` holds every frame of any engine but Jolt 120 ms
 * (about 7 fps), like Chrome on Linux (docs/verification.md).
 */
const SLOW = 'debug&frameDelay=120';
/** localStorage key of an engine's remembered slowness (`slowRecordKey`). */
const recordKey = (id: string) => `cloth.slow.${id}`;
/** Warm-up (3 s) + three slow seconds + loading, with room for a busy machine. */
const SWITCH_TIMEOUT = 30_000;

test.use({ allowConsole: [/\[engine\] (Veil|NeDO) runs at \d+ fps here/] });

function notice(page: Page) {
  return page.locator('stage-overlay .notice');
}

function record(page: Page, id = 'veil'): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), recordKey(id));
}

test('the automatic Veil, too slow, switches to Jolt, says why, and later visits start on Jolt', async ({
  page,
}) => {
  test.slow();
  await page.goto(`./?${SLOW}`);
  await expect.poll(() => panelProp(page, 'engineId')).toBe('veil');
  await expect(notice(page)).toContainText(
    /Veil ran at \d+ fps on this device, so we switched to Jolt\./,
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

test('"Try Veil anyway" goes back to Veil, forgets, and then only offers the switch', async ({
  page,
}) => {
  test.slow();
  await page.goto(`./?${SLOW}`);
  const tryVeil = notice(page).getByRole('button', { name: 'Try Veil anyway' });
  await expect(tryVeil).toBeVisible({ timeout: SWITCH_TIMEOUT });
  await expectEngineRunning(page, 'jolt');
  await tryVeil.click();
  await expectEngineRunning(page, 'veil');
  await expect(page).toHaveURL(/engine=veil/);
  expect(await record(page)).toBeNull();
  await expect(notice(page)).toHaveCount(0);

  // Asked for by name now: still slow, so the switch is offered, not made.
  const switchToJolt = notice(page).getByRole('button', { name: 'Switch to Jolt' });
  await expect(switchToJolt).toBeVisible({ timeout: SWITCH_TIMEOUT });
  await expect(notice(page)).toContainText(/Veil is running at \d+ fps on this device\./);
  expect(await panelProp(page, 'engineId')).toBe('veil');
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
  expect(await record(page, 'nedo')).toBeNull();
  await notice(page).getByRole('button', { name: 'Close' }).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await panelProp(page, 'engineId')).toBe('nedo');
});

test('a fast Veil is left alone', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await page.waitForTimeout(8000);
  expect(await panelProp(page, 'engineId')).toBe('veil');
  await expect(notice(page)).toHaveCount(0);
  expect(await record(page)).toBeNull();
});
