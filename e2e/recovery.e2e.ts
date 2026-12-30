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

/**
 * The GPU engines can't load: Veil's lazily loaded module and NeDO's weights requests fail, so
 * their `create` rejects.
 */
async function breakGpuEngines(page: Page): Promise<void> {
  await page.route('**/VeilEngine-*.js', (route) => route.abort());
  await page.route('**/*.nedw', (route) => route.abort());
}

test.describe('when the GPU engines cannot start', () => {
  test.use({ allowConsole: [/ERR_FAILED|\[engine\]/] });

  test('at startup the demo falls back to Jolt and says so', async ({ page }) => {
    await breakGpuEngines(page);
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
    await breakGpuEngines(page);
    await page.goto('./?debug');
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect(page.locator('debug-overlay .failure')).toContainText(/^Veil failed: .+/);
  });

  test('switching from Jolt keeps Jolt running and the state on Jolt', async ({ page }) => {
    await breakGpuEngines(page);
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

  test('in a narrow window the message wraps beside the panel instead of running under it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await breakGpuEngines(page);
    await page.goto('./');
    const status = page.locator('#status');
    await expect(status).toContainText('Showing Jolt instead');
    const box = (await status.boundingBox())!;
    const side = (await panel(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(side.x);
  });
});

/**
 * The default engine's (Veil's) first compute pipeline fails, once per tab: after its world and GPU
 * buffers exist, so the failure lands halfway through its start. `lose-device` destroys the GPU device first, as a
 * software adapter giving up does, and the reload then starts normally. `lose-device-twice` also
 * destroys the device the reload gets, as when WebGPU itself doesn't work.
 */
async function failMidStart(
  page: Page,
  how: 'reject' | 'lose-device' | 'lose-device-twice',
): Promise<void> {
  await page.addInitScript((how) => {
    const losses = Number(sessionStorage.getItem('test.nedo-failed') ?? '0');
    if (losses === 0) {
      const proto = GPUDevice.prototype;
      const original = Object.getOwnPropertyDescriptor(proto, 'createComputePipelineAsync')!;
      proto.createComputePipelineAsync = function (descriptor) {
        Object.defineProperty(proto, 'createComputePipelineAsync', original);
        sessionStorage.setItem('test.nedo-failed', '1');
        if (how === 'reject') return Promise.reject(new Error('injected pipeline failure'));
        this.destroy();
        return this.createComputePipelineAsync(descriptor);
      };
    } else if (losses === 1 && how === 'lose-device-twice') {
      sessionStorage.setItem('test.nedo-failed', '2');
      const proto = GPUAdapter.prototype;
      const original = Object.getOwnPropertyDescriptor(proto, 'requestDevice')!;
      proto.requestDevice = async function (descriptor) {
        const request = original.value as GPUAdapter['requestDevice'];
        const device = await request.call(this, descriptor);
        setTimeout(() => device.destroy(), 500);
        return device;
      };
    }
  }, how);
}

test.describe('when Veil fails halfway through its start', () => {
  test.use({ allowConsole: [/\[engine\]|\[render\]/] });

  test('a failure after its GPU buffers exist still falls back to Jolt', async ({ page }) => {
    await failMidStart(page, 'reject');
    await page.goto('./');
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect.poll(() => panelProp(page, 'loading')).toBe(false);
    await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
    await expect(page.locator('#status')).toContainText('Showing Jolt instead');
  });

  test('losing the GPU device reloads the same look on Jolt, and says why', async ({ page }) => {
    await failMidStart(page, 'lose-device');
    await page.goto('./?style=maxi&color=sage');
    await expect(page).toHaveURL(/engine=jolt/);
    await expect(page).toHaveURL(/style=maxi/);
    await expect.poll(() => panelProp(page, 'engineId')).toBe('jolt');
    await expect.poll(() => panelProp(page, 'loading')).toBe(false);
    await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
    await expect(page.locator('#status')).toContainText(
      'The GPU stopped while Veil was starting. Showing Jolt instead.',
    );
  });

  test('losing it again right after the reload turns WebGPU off for the tab', async ({ page }) => {
    await failMidStart(page, 'lose-device-twice');
    await page.goto('./?style=maxi');
    await expect(page.locator('#status')).toContainText(
      'The GPU stopped again, so WebGPU is off. Showing Jolt.',
    );
    await expect(page).toHaveURL(/engine=jolt/);
    await expect(page).toHaveURL(/style=maxi/);
    await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
    await openSettings(page);
    // Veil and NeDO need WebGPU, which is off for this tab now: Jolt draws with WebGL 2.
    await expect(panel(page).getByRole('radio', { name: /Veil/ })).toBeDisabled();
    await expect(panel(page).getByRole('radio', { name: /NeDO/ })).toBeDisabled();
  });
});
