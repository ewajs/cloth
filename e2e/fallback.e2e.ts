import { expect, expectEngineRunning, panel, test } from './fixtures';

// three.js says it falls back to WebGL 2; that is the point of this project.
test.use({ allowConsole: [/WebGPU is not available, running under WebGL2 backend/] });

test.beforeEach(async ({ page }) => {
  // Like a browser without WebGPU (e.g. Safari before 26, or an in-app browser).
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }),
  );
  await page.goto('./');
});

test('without WebGPU the demo starts on Jolt', async ({ page }) => {
  await expectEngineRunning(page, 'jolt');
});

test('NeDO stays visible, disabled, with how to get it', async ({ page }) => {
  await expect(panel(page).getByRole('radio', { name: /NeDO/ })).toBeDisabled();
  await expect(panel(page)).toContainText('Needs WebGPU');
});

test('comparing engines is offered only where both run', async ({ page }) => {
  await expectEngineRunning(page, 'jolt');
  await expect(panel(page).getByRole('button', { name: 'Compare side by side' })).toBeDisabled();
});
