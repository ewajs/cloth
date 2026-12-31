import {
  card,
  closeCards,
  expect,
  expectEngineRunning,
  openMenu,
  openTab,
  panel,
  panelProp,
  pick,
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
  await openMenu(page);
  await expect(card(page, 'menu').getByRole('button', { name: 'Compare engines' })).toHaveAttribute(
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
  await openMenu(page);
  const compare = card(page, 'menu').getByRole('button', { name: 'Compare engines' });
  await compare.click();
  await expectComparing(page, 'veil', 'nedo');
  await expect(page).toHaveURL(/[?&]compare(&|$)/);

  // "Compare with" picks the right one among the others.
  await card(page, 'menu').getByRole('button', { name: 'Jolt', exact: true }).click();
  await expectComparing(page, 'veil', 'jolt');
  await expect(page).toHaveURL(/[?&]compare=jolt/);

  // The engine picked on the left keeps the right one unless they are the same.
  await card(page, 'menu').getByRole('radio', { name: /NeDO/ }).click();
  await expectComparing(page, 'nedo', 'jolt');
  await card(page, 'menu').getByRole('radio', { name: /Jolt/ }).click();
  await expectComparing(page, 'jolt', 'veil');
  await closeCards(page);

  // Choices apply to both stages: a new style reaches the right one too.
  const before = await page.evaluate(() => window.cloth!.partnerPositions()!.length);
  await panel(page).getByRole('button', { name: 'Babydoll', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => window.cloth!.partnerPositions()?.length ?? 0))
    .not.toBe(before);

  await openMenu(page);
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

/** Waits until two fabrics stand side by side on one engine, each named over its garment. */
async function expectFabrics(page: Page, engine: string, left: string, right: string) {
  await expect(page.locator('stage-overlay .tag')).toHaveText([left, right]);
  await expectEngineRunning(page, engine);
  // Same garment, same size: the same mesh in both fabrics (a new one takes a frame to read back),
  // but for chiffon on Veil, whose mesh is finer (`capabilities.meshDetail`).
  const finer = (fabric: string) => engine === 'veil' && fabric === 'Chiffon';
  const expected = Math.sign(Number(finer(left)) - Number(finer(right)));
  const vertices = () =>
    page.evaluate(() => [
      window.cloth!.positions()?.length ?? 0,
      window.cloth!.twinPositions()?.length ?? 0,
    ]);
  await expect
    .poll(async () => {
      const [mine, twin] = await vertices();
      return mine > 0 && twin > 0 && Math.sign(mine - twin) === expected;
    })
    .toBe(true);
  expect(await engines(page)).toEqual([engine, null]);
}

test('a link names two fabrics and opens both on one engine', async ({ page }) => {
  await page.goto('./?fabric=satin&compare=velvet&debug');
  await expectFabrics(page, 'veil', 'Satin', 'Velvet');
  await expect(page).toHaveURL(/\?fabric=satin&compare=velvet/);
  await page.goto('./?engine=jolt&display=form&fabric=chiffon&compare=denim&debug');
  await expectFabrics(page, 'jolt', 'Chiffon', 'Denim');
});

test('Compare fabrics starts with the most different one, and follows what is picked', async ({
  page,
}) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await pick(page, 'Fabric', 'Compare fabrics');
  await expectFabrics(page, 'veil', 'Satin', 'Denim');
  await expect(page).toHaveURL(/\?fabric=satin&compare=denim/);

  // "Compare with" offers the garment's other fabrics, never the one on the left.
  const versus = panel(page).getByRole('group', { name: 'Compare with', exact: true });
  await expect(versus.getByRole('button', { name: 'Satin', exact: true })).toHaveCount(0);
  await versus.getByRole('button', { name: 'Cotton', exact: true }).click();
  await expectFabrics(page, 'veil', 'Satin', 'Cotton');

  // Picking the right one on the left moves the right one on. A print goes on both.
  const fabrics = panel(page).getByRole('group', { name: 'Fabric', exact: true });
  await fabrics.getByRole('button', { name: 'Cotton', exact: true }).click();
  await expectFabrics(page, 'veil', 'Cotton', 'Chiffon');
  await button('Dots').click();
  await expect(page).toHaveURL(/fabric=cotton&print=dots&compare=chiffon/);

  // A size keeps both; so does a garment made in other fabrics, with its own pair.
  await pick(page, 'Size', 'XL');
  await expectFabrics(page, 'veil', 'Cotton', 'Chiffon');
  await pick(page, 'Garment', 'Hoodie');
  await expectFabrics(page, 'veil', 'Fleece', 'Jersey');

  // Jeans come in denim only: comparing goes off, and the button says why.
  await button('Jeans').click();
  await expect(page.locator('stage-overlay .tag')).toHaveCount(0);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);
  await expect(page).not.toHaveURL(/compare/);
  expect(await page.evaluate(() => window.cloth!.twinPositions())).toBeNull();
  await openTab(page, 'Fabric');
  await expect(button('Compare fabrics')).toBeDisabled();
  await expect(button('Compare fabrics')).toHaveAccessibleDescription(
    'This garment comes in one fabric only',
  );
});

test('two fabrics stand on the same try-on body, and turning it off leaves one', async ({
  page,
}) => {
  await page.goto('./?display=form&size=l&body=95-76-100&fabric=satin&compare=cotton&debug');
  await expectFabrics(page, 'veil', 'Satin', 'Cotton');
  await pick(page, 'Size', 'Use the standard form');
  await expect(page).not.toHaveURL(/body=/);
  await expectFabrics(page, 'veil', 'Satin', 'Cotton');
  await pick(page, 'Fabric', 'Compare fabrics');
  await expect(page.locator('stage-overlay .tag')).toHaveCount(0);
  await expect(page).not.toHaveURL(/compare/);
});
