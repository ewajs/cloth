import {
  closeSettings,
  expect,
  expectEngineRunning,
  openSettings,
  panel,
  panelProp,
  test,
  type Page,
} from './fixtures';

/** NeDO's weights request fails, so NeDO's `create` rejects. */
async function breakNedo(page: Page): Promise<void> {
  await page.route('**/*.nedw', (route) => route.abort());
}

test.describe('when NeDO cannot start', () => {
  test.use({ allowConsole: [/ERR_FAILED|\[engine\]/] });

  test('at startup the demo falls back to Jolt and says so', async ({ page }) => {
    await breakNedo(page);
    await page.goto('./');
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect.poll(() => panelProp(page, 'loading')).toBe(false);
    await expect(page.locator('#status')).toContainText('Showing Jolt instead');
    await expect(page).toHaveURL(/engine=jolt/);
    await openSettings(page);
    await expect(panel(page).getByRole('radio', { name: /Jolt/ })).toBeChecked();
  });

  test('under ?debug the overlay says why, readable on a phone without developer tools', async ({
    page,
  }) => {
    await breakNedo(page);
    await page.goto('./?debug');
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect(page.locator('debug-overlay .failure')).toContainText(/^NeDO failed: .+/);
  });

  test('switching from Jolt keeps Jolt running and the state on Jolt', async ({ page }) => {
    await breakNedo(page);
    await page.goto('./?engine=jolt');
    await expectEngineRunning(page, 'jolt');
    await openSettings(page);
    await panel(page).getByRole('radio', { name: /NeDO/ }).check();
    await expect(page.locator('#status')).toContainText('Could not start NeDO');
    expect(await panelProp(page, 'engineId')).toBe('jolt');
    await expect(page).toHaveURL(/engine=jolt/);
    await expect(panel(page).getByRole('radio', { name: /Jolt/ })).toBeChecked();
    await closeSettings(page);
    // The next display change reloads Jolt, not the broken engine.
    await panel(page).getByRole('button', { name: 'Dress form', exact: true }).click();
    await expect.poll(() => panelProp(page, 'loading')).toBe(false);
    expect(await panelProp(page, 'engineId')).toBe('jolt');
  });
});
