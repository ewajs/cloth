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

/** The control panel (its shadow DOM is open, so locators reach inside it). */
export function panel(page: Page): Locator {
  return page.locator('cloth-panel');
}

/** The gear that swaps the panel between the garment's controls and the settings. */
function gear(page: Page): Locator {
  return panel(page).getByRole('button', { name: /^(Settings|Ajustes)$/ });
}

/** Shows the settings behind the gear (engine, comparing engines, language, theme). */
export async function openSettings(page: Page): Promise<void> {
  if ((await gear(page).getAttribute('aria-pressed')) !== 'true') await gear(page).click();
  await expect(gear(page)).toHaveAttribute('aria-pressed', 'true');
}

/** Goes back from the settings to the garment's controls. */
export async function closeSettings(page: Page): Promise<void> {
  if ((await gear(page).getAttribute('aria-pressed')) === 'true') await gear(page).click();
  await expect(gear(page)).toHaveAttribute('aria-pressed', 'false');
}

/** Reads a property of the panel element, e.g. the active engine id or the fps readout. */
export function panelProp<T>(page: Page, name: string): Promise<T> {
  return page.evaluate((n) => (document.querySelector('cloth-panel') as never)[n], name);
}

/** Waits until `engineId` is the active engine, has finished loading and is rendering frames. */
export async function expectEngineRunning(page: Page, engineId: string): Promise<void> {
  await expect.poll(() => panelProp(page, 'engineId')).toBe(engineId);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);
  await expect.poll(() => panelProp<number | null>(page, 'fps')).toBeGreaterThan(0);
  await expect(page.locator('#status')).toBeEmpty();
}
