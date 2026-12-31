import { test as base, expect, type Locator, type Page } from '@playwright/test';

/**
 * Console messages any test may produce. Chrome logs this GPU stall when Playwright reads pixels back
 * for a screenshot; it is caused by the test, not the app.
 */
const ALWAYS_ALLOWED: readonly RegExp[] = [/GPU stall due to ReadPixels/];

interface Fixtures {
  /** Console errors or warnings this test expects; anything else fails it. */
  allowConsole: readonly RegExp[];
  /** Fails the test on any unexpected console error or warning, page error or failed request. */
  consoleGuard: void;
}

/**
 * Every test fails on an unexpected console error or warning, page error or HTTP error, as in Lux
 * Studio and Gravitas. A test that causes one on purpose lists it with `test.use({ allowConsole })`.
 */
export const test = base.extend<Fixtures>({
  allowConsole: [[], { option: true }],
  consoleGuard: [
    async ({ page, allowConsole }, use) => {
      const problems: string[] = [];
      const allowed = (text: string) =>
        [...ALWAYS_ALLOWED, ...allowConsole].some((pattern) => pattern.test(text));
      page.on('console', (msg) => {
        if ((msg.type() === 'error' || msg.type() === 'warning') && !allowed(msg.text())) {
          problems.push(`[console.${msg.type()}] ${msg.text()}`);
        }
      });
      page.on('pageerror', (err) => problems.push(`[pageerror] ${err.message}`));
      page.on('response', (res) => {
        if (res.status() >= 400) problems.push(`[http ${res.status()}] ${res.url()}`);
      });
      await use();
      expect(problems, 'unexpected console output').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect, type Page };

/** The garment's panel (its shadow DOM is open, so locators reach inside it). */
export function panel(page: Page): Locator {
  return page.locator('cloth-panel');
}

/** The bar on top: the brand, Share and Menu. */
export function topBar(page: Page): Locator {
  return page.locator('top-bar');
}

/** The panel's tabs, by the English name. */
export type TabName = 'Garment' | 'Fabric' | 'Color' | 'Size' | 'Motion';

/** Brings one of the panel's tabs into view. */
export async function openTab(page: Page, name: TabName): Promise<void> {
  const tab = panel(page).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Picks an option (or presses a button) in one of the panel's tabs. */
export async function pick(page: Page, tab: TabName, name: string): Promise<void> {
  await openTab(page, tab);
  await panel(page).getByRole('button', { name, exact: true }).click();
}

const CARDS = { share: /^(Share|Compartir)/, menu: /^(Menu|Menú)$/ } as const;

/** One of the top bar's cards. */
export function card(page: Page, id: keyof typeof CARDS): Locator {
  return topBar(page).locator(`#${id}`);
}

async function openCard(page: Page, id: keyof typeof CARDS): Promise<void> {
  if (await card(page, id).isVisible()) return;
  await topBar(page).getByRole('button', { name: CARDS[id] }).click();
  await expect(card(page, id)).toBeVisible();
}

/** Opens the Menu card (engine, comparing engines, language, theme, about, credits). */
export const openMenu = (page: Page): Promise<void> => openCard(page, 'menu');

/** Opens the Share card (link, photo, clip, embed code). */
export const openShare = (page: Page): Promise<void> => openCard(page, 'share');

/** Closes whichever card is open, as a visitor would from the keyboard. */
export async function closeCards(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(card(page, 'menu')).toBeHidden();
  await expect(card(page, 'share')).toBeHidden();
}

/** Reads a property of the panel, e.g. the active engine id, or of the top bar, e.g. the fps. */
export function panelProp<T>(page: Page, name: string): Promise<T> {
  return page.evaluate((n) => {
    const owner = [...document.querySelectorAll('cloth-panel, top-bar')].find((el) => n in el);
    return (owner as never)[n];
  }, name);
}

/** Waits until `engineId` is the active engine, has finished loading and is rendering frames. */
export async function expectEngineRunning(page: Page, engineId: string): Promise<void> {
  await expect.poll(() => panelProp(page, 'engineId')).toBe(engineId);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);
  await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
  await expect(page.locator('#status')).toBeEmpty();
}
