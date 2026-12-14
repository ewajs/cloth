import {
  closeSettings,
  expect,
  expectEngineRunning,
  openSettings,
  panel,
  test,
  type Page,
} from './fixtures';

/** Engine ids on the left and the right (`window.cloth` appears once the page has started). */
const engines = (page: Page) =>
  page.evaluate(() => [window.cloth?.engineId() ?? null, window.cloth?.partnerEngineId() ?? null]);

const NAMES: Record<string, string> = { veil: 'Veil', nedo: 'NeDO', jolt: 'Jolt' };

/** Waits until both stages run, the picked engine on the left and the other on the right. */
async function expectComparing(page: Page, left: string, right: string): Promise<void> {
  await expect.poll(() => engines(page), { timeout: 20_000 }).toEqual([left, right]);
  const tags = page.locator('stage-overlay .tag');
  await expect(tags).toHaveText([NAMES[left], NAMES[right]]);
}

test('a compare link opens both engines side by side, each named', async ({ page }) => {
  await page.goto('./?display=form&compare&debug');
  await expectEngineRunning(page, 'veil');
  await expectComparing(page, 'veil', 'nedo');
  await openSettings(page);
  await expect(panel(page).getByRole('button', { name: 'Compare side by side' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a compare link can name the engine on the right', async ({ page }) => {
  await page.goto('./?compare=jolt&debug');
  await expectComparing(page, 'veil', 'jolt');
  await page.goto('./?engine=jolt&compare&debug');
  await expectComparing(page, 'jolt', 'veil');
});

test('picking engines on either side; turning it off leaves one', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await openSettings(page);
  const compare = panel(page).getByRole('button', { name: 'Compare side by side' });
  await compare.click();
  await expectComparing(page, 'veil', 'nedo');
  await expect(page).toHaveURL(/[?&]compare(&|$)/);

  // "Compare with" picks the right one among the others.
  await panel(page).getByRole('button', { name: 'Jolt', exact: true }).click();
  await expectComparing(page, 'veil', 'jolt');
  await expect(page).toHaveURL(/[?&]compare=jolt/);

  // The engine picked on the left keeps the right one unless they are the same.
  await panel(page).getByRole('radio', { name: /NeDO/ }).click();
  await expectComparing(page, 'nedo', 'jolt');
  await panel(page).getByRole('radio', { name: /Jolt/ }).click();
  await expectComparing(page, 'jolt', 'veil');
  await closeSettings(page);

  // Choices apply to both stages: a new style reaches the right one too.
  const before = await page.evaluate(() => window.cloth!.partnerPositions()!.length);
  await panel(page).getByRole('button', { name: 'Babydoll', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => window.cloth!.partnerPositions()?.length ?? 0))
    .not.toBe(before);

  await openSettings(page);
  await compare.click();
  await expect.poll(() => engines(page)).toEqual(['jolt', null]);
  await expect(page.locator('stage-overlay .tag')).toHaveCount(0);
  await expect(page).not.toHaveURL(/compare/);
});

test('the cloth on the right can be dragged', async ({ page }) => {
  await page.goto('./?display=form&compare&debug');
  await expectComparing(page, 'veil', 'nedo');
  await page.waitForTimeout(2500); // let both settle
  // Grab the right garment at the tag's x, at mid height, and pull it to the side.
  const tag = page.locator('stage-overlay .tag').nth(1);
  const box = (await tag.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = page.viewportSize()!.height * 0.62;
  const positions = () => page.evaluate(() => window.cloth!.partnerPositions()!);
  const rest = await positions();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 160, y, { steps: 12 });
  await page.waitForTimeout(600);
  const pulled = await positions();
  await page.mouse.up();
  // How far the most moved point went: a grab drags part of the cloth by many centimeters.
  let moved = 0;
  for (let i = 0; i < rest.length; i += 3) {
    const d = Math.hypot(
      pulled[i] - rest[i],
      pulled[i + 1] - rest[i + 1],
      pulled[i + 2] - rest[i + 2],
    );
    moved = Math.max(moved, d);
  }
  expect(moved).toBeGreaterThan(0.1);
});
