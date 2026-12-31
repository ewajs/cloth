import { readCloth } from './cloth';
import {
  card,
  closeCards,
  expect,
  expectEngineRunning,
  openMenu,
  openShare,
  openTab,
  panel,
  pick,
  test,
  topBar,
  type Page,
} from './fixtures';

/** Clicks every option the panel offers in one engine; any console error fails the test. */
async function exerciseControls(page: Page, engineId: string): Promise<void> {
  await expectEngineRunning(page, engineId);
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await openTab(page, 'Garment');
  for (const style of ['Long V', 'Babydoll', 'Maxi', 'Chemise', 'Tank', 'Slip'])
    await button(style).click();
  await openTab(page, 'Fabric');
  for (const fabric of ['Lace trim', 'Chiffon', 'Modal', 'Cotton', 'Lace', 'Velvet', 'Satin'])
    await button(fabric).click();
  for (const print of ['Dots', 'Stripes', 'Gingham', 'Floral', 'Leopard', 'Plain']) {
    await button(print).click();
    await expect(button(print)).toHaveAttribute('aria-pressed', 'true');
  }
  await openTab(page, 'Color');
  for (const color of ['Blush', 'Champagne', 'Sage', 'Dusty blue', 'Wine', 'Midnight', 'Ivory']) {
    await button(color).click();
    await expect(button(color)).toHaveAttribute('aria-pressed', 'true');
  }
  await pick(page, 'Garment', 'Dress form');
  await expectEngineRunning(page, engineId);
  await openTab(page, 'Size');
  for (const size of ['XL', 'XS', 'S']) {
    await button(size).click();
    await expect(button(size)).toHaveAttribute('aria-pressed', 'true');
    await expectEngineRunning(page, engineId);
  }
  await openTab(page, 'Motion');
  for (const option of ['Strong', 'Back', 'Left', 'Light', 'Off', 'Orbit', 'Fixed']) {
    await button(option).click();
    await expect(button(option)).toHaveAttribute('aria-pressed', 'true');
  }
  await button('Reset cloth').click();
  await openTab(page, 'Garment');
  await button('Hanger').click();
  await expectEngineRunning(page, engineId);
}

test('every control works on Veil', async ({ page }) => {
  await page.goto('./');
  await exerciseControls(page, 'veil');
});

test('every control works on NeDO', async ({ page }) => {
  await page.goto('./?engine=nedo');
  await exerciseControls(page, 'nedo');
});

test('every control works on Jolt', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await openMenu(page);
  await card(page, 'menu').getByRole('radio', { name: /Jolt/ }).check();
  await closeCards(page);
  await exerciseControls(page, 'jolt');
});

test('Shuffle puts a new look on the cloth each time', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  const shuffle = panel(page).getByRole('button', { name: 'Shuffle', exact: true });
  let vertices = (await readCloth(page)).positions!.length;
  let search = new URL(page.url()).search;
  for (let i = 0; i < 3; i++) {
    await shuffle.click();
    await expect.poll(() => new URL(page.url()).search).not.toBe(search);
    search = new URL(page.url()).search;
    // Every style has its own number of rings, so the new style is on the cloth, not just the URL.
    // While the garment is rebuilt there are briefly no positions: that counts as not yet.
    const count = async () => (await readCloth(page)).positions?.length ?? vertices;
    await expect.poll(count).not.toBe(vertices);
    vertices = await count();
  }
});

test('dragging the cloth and orbiting around it raise no errors', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  // The slip hangs in the middle of the view; its skirt is below the center.
  await page.mouse.move(700, 600);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) await page.mouse.move(700 + i * 12, 600 - i * 4);
  await page.mouse.up();
  await page.mouse.move(250, 450);
  await page.mouse.down();
  await page.mouse.move(450, 450, { steps: 10 });
  await page.mouse.up();
  await expectEngineRunning(page, 'veil');
});

test('scrolling over the garment zooms to its weave, in every kind of weave', async ({ page }) => {
  // Satin, plain weave, gauze, knit, pile and fuzz each build their own shader.
  const looks = ['', '&fabric=cotton', '&fabric=chiffon', '&fabric=velvet', '&garment=tee'];
  for (const look of [...looks, '&garment=hoodie']) {
    await page.goto(`./?debug${look}`);
    await expectEngineRunning(page, 'veil');
    await page.mouse.move(690, 450);
    const distance = () => page.evaluate(() => window.cloth!.cameraDistance());
    expect(await distance()).toBeGreaterThan(2);
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -100);
    await expect.poll(distance).toBeLessThan(0.6);
    await expectEngineRunning(page, 'veil');
  }
});

test('the theme setting switches to dark and back to the system, and the choice persists', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await openMenu(page);
  const theme = (name: string) => card(page, 'menu').getByRole('button', { name, exact: true });
  await theme('Dark').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expectEngineRunning(page, 'veil');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await openMenu(page);
  await expect(theme('Dark')).toHaveAttribute('aria-pressed', 'true');
  await theme('System').click(); // light here
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('the stored or system theme is set before the app loads, so dark mode never flashes', async ({
  page,
}) => {
  // Without the app's JavaScript only the inline script in index.html can set the theme.
  await page.route(/\.js$/, (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  const html = page.locator('html');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => localStorage.setItem('cloth.theme', 'light'));
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('a control pressed from the keyboard keeps focus while the stage reloads', async ({
  page,
}) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const form = panel(page).getByRole('button', { name: 'Dress form', exact: true });
  await form.focus();
  await page.keyboard.press('Enter');
  await expect(form).toBeDisabled(); // aria-disabled while it loads
  await expect(form).toBeFocused();
  await expectEngineRunning(page, 'veil');
  await expect(form).toBeEnabled();
  await expect(form).toBeFocused();
});

test('the panel folds to its header and back', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await openTab(page, 'Fabric');
  await panel(page).getByRole('button', { name: 'Hide controls' }).click();
  await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeHidden();
  await expect(panel(page).getByRole('tab', { name: 'Fabric' })).toBeHidden();
  await expect(panel(page).getByRole('heading')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Show controls' }).click();
  await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeVisible();
});

test('the panel is titled by the garment, and names what it is made in', async ({ page }) => {
  await page.goto('./?style=maxi&print=dots&color=wine&size=m');
  await expectEngineRunning(page, 'veil');
  await expect(topBar(page).getByRole('heading', { level: 1 })).toHaveText('Cloth');
  await expect(panel(page).getByRole('heading')).toHaveText('Maxi nightgown');
  await expect(panel(page).locator('.subtitle')).toHaveText('Satin, dots, wine, size M');
  await pick(page, 'Garment', 'Hoodie');
  await expect(panel(page).getByRole('heading')).toHaveText('Hoodie');
});

test('the tabs work from the keyboard, one stop in the tab order', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const tab = (name: string) => panel(page).getByRole('tab', { name, exact: true });
  const rows = panel(page).getByRole('tabpanel');
  await expect(rows).toHaveAccessibleName('Garment');
  await tab('Garment').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Fabric')).toBeFocused();
  await expect(tab('Fabric')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('Garment')).toHaveAttribute('aria-selected', 'false');
  await expect(rows).toHaveAccessibleName('Fabric');
  await page.keyboard.press('End');
  await expect(tab('Motion')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Garment')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tab('Motion')).toBeFocused();
  // The next stop is the tab's content, not another tab.
  await page.keyboard.press('Tab');
  await expect(panel(page).getByRole('button', { name: 'Still', exact: true })).toBeFocused();
});

test('the menu opens from the keyboard, and gives focus back when it or its dialog closes', async ({
  page,
}) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const menu = topBar(page).getByRole('button', { name: 'Menu', exact: true });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(card(page, 'menu').getByRole('radio', { name: /Veil/ })).toBeChecked();
  // NeDO's license is next to it.
  await expect(card(page, 'menu')).toContainText('non-commercial research use only');
  await page.keyboard.press('Escape');
  await expect(card(page, 'menu')).toBeHidden();
  await expect(menu).toBeFocused();
  // From inside the card too.
  await openMenu(page);
  await card(page, 'menu').getByRole('button', { name: 'Dark', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(card(page, 'menu')).toBeHidden();
  await expect(menu).toBeFocused();
  await openMenu(page);
  await card(page, 'menu').getByRole('button', { name: 'Credits and licenses' }).click();
  const dialog = topBar(page).getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
  // Opening one card closes the other; so does pressing the stage.
  await openMenu(page);
  await openShare(page);
  await expect(card(page, 'menu')).toBeHidden();
  await page.mouse.click(120, 700);
  await expect(card(page, 'share')).toBeHidden();
});
