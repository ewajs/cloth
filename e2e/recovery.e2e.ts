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

/**
 * NeDO's first compute pipeline fails, once per tab: after its world and GPU buffers exist, so the
 * failure lands halfway through NeDO's start. `lose-device` destroys the GPU device first, as a
 * software adapter giving up does (the reload after it must then start normally).
 */
async function failNedoMidStart(page: Page, how: 'reject' | 'lose-device'): Promise<void> {
  await page.addInitScript((how) => {
    if (sessionStorage.getItem('test.nedo-failed')) return;
    const proto = GPUDevice.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, 'createComputePipelineAsync')!;
    proto.createComputePipelineAsync = function (descriptor) {
      Object.defineProperty(proto, 'createComputePipelineAsync', original);
      sessionStorage.setItem('test.nedo-failed', '1');
      if (how === 'reject') return Promise.reject(new Error('injected pipeline failure'));
      this.destroy();
      return this.createComputePipelineAsync(descriptor);
    };
  }, how);
}

test.describe('when NeDO fails halfway through its start', () => {
  test.use({ allowConsole: [/\[engine\]|\[render\]/] });

  test('a failure after its GPU buffers exist still falls back to Jolt', async ({ page }) => {
    await failNedoMidStart(page, 'reject');
    await page.goto('./');
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect.poll(() => panelProp(page, 'loading')).toBe(false);
    await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
    await expect(page.locator('#status')).toContainText('Showing Jolt instead');
  });

  test('losing the GPU device reloads the same look on Jolt, and says why', async ({ page }) => {
    await failNedoMidStart(page, 'lose-device');
    await page.goto('./?style=maxi&color=sage');
    await expect(page).toHaveURL(/engine=jolt/);
    await expect(page).toHaveURL(/style=maxi/);
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect.poll(() => panelProp(page, 'loading')).toBe(false);
    await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
    await expect(page.locator('#status')).toContainText(
      'The GPU stopped while NeDO was starting, so the page reloaded with Jolt.',
    );
  });
});
