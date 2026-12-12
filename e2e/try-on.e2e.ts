import { expect, expectEngineRunning, panel, panelProp, test } from './fixtures';

test('try it on: measurements shape the form, pick the size that fits, and can be undone', async ({
  page,
}) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  await panel(page).getByRole('button', { name: 'Try it on your measurements' }).click();

  const dialog = page.getByRole('dialog', { name: 'Try it on' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('spinbutton', { name: /Bust/ }).fill('95');
  await dialog.getByRole('spinbutton', { name: /Waist/ }).fill('76');
  await dialog.getByRole('spinbutton', { name: /Hips/ }).fill('100');
  await expect(dialog).toContainText('Your size: L');
  await dialog.getByRole('button', { name: 'Try it on' }).click();
  await expect(dialog).toBeHidden();

  // The dress form, shaped to the body, in the size that fits.
  await expect(page).toHaveURL(/display=form&size=l&body=95-76-100/);
  await expectEngineRunning(page, 'nedo');
  await expect(panel(page)).toContainText('On your measurements: 95 · 76 · 100 cm.');
  const size = (label: string) => panel(page).getByRole('button', { name: label, exact: true });
  for (const small of ['XS', 'S', 'M']) await expect(size(small)).toBeDisabled();
  // A larger size is fine: it hangs looser.
  await size('XL').click();
  await expect(page).toHaveURL(/size=xl&body=95-76-100/);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);

  await panel(page).getByRole('button', { name: 'Use the standard form' }).click();
  await expect(page).not.toHaveURL(/body=/);
  await expect.poll(() => panelProp(page, 'loading')).toBe(false);
  await expect(size('S')).toBeEnabled();
  await expect(
    panel(page).getByRole('button', { name: 'Try it on your measurements' }),
  ).toBeVisible();
});

test('a shared try-on link opens on that body, and the dialog starts from it', async ({ page }) => {
  await page.goto('./?display=form&size=m&body=88-70-96');
  await expectEngineRunning(page, 'nedo');
  await panel(page).getByRole('button', { name: 'Change' }).click();
  const dialog = page.getByRole('dialog', { name: 'Try it on' });
  await expect(dialog.getByRole('spinbutton', { name: /Waist/ })).toHaveValue('70');
  await expect(dialog).toContainText('Your size: M');
});
