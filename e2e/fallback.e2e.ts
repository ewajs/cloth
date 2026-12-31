import { card, expect, expectEngineRunning, openMenu, test } from './fixtures';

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

test('Veil and NeDO stay visible, disabled, with how to get them', async ({ page }) => {
  await openMenu(page);
  await expect(card(page, 'menu').getByRole('radio', { name: /Veil/ })).toBeDisabled();
  await expect(card(page, 'menu').getByRole('radio', { name: /NeDO/ })).toBeDisabled();
  await expect(card(page, 'menu')).toContainText('Needs WebGPU');
});

test('comparing engines is offered only where both run', async ({ page }) => {
  await expectEngineRunning(page, 'jolt');
  await openMenu(page);
  const compare = card(page, 'menu').getByRole('button', { name: 'Compare engines' });
  await expect(compare).toBeDisabled();
  // Why, in words a keyboard, touch or screen reader visitor gets too (not only a tooltip).
  await expect(compare).toHaveAccessibleDescription(
    'Comparing needs two engines, and Veil and NeDO need WebGPU',
  );
  await expect(card(page, 'menu').getByText('Comparing needs two engines')).toBeVisible();
});
