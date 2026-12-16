import { expect, test } from '@playwright/test';

test('dispatch keeps transcript order and reports completion without moving focus @cross-browser', async ({
  page,
}) => {
  await page.goto('/accessibility-chat.html');
  const composer = page.getByRole('textbox', { name: 'Message dispatch' });
  const log = page.getByRole('log');
  const status = page.getByRole('status');
  await composer.fill('When will truck 42 arrive?');
  // Wait for the draft to render before starting the timed reply on a cold browser.
  await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
  await composer.press('Enter');
  await expect(log).toHaveAttribute('aria-busy', 'true');
  await expect(status).toHaveText('');
  await expect(status).toHaveText('Dispatch reply complete.');
  await expect(log).not.toHaveAttribute('aria-busy', 'true');
  await expect(log.getByRole('article')).toHaveText([
    /Ask me for the arrival time/,
    /When will truck 42 arrive/,
    /Truck 42 will arrive at noon/,
  ]);
  await expect(composer).toBeFocused();
  await composer.fill('Check again');
  await composer.press('Enter');
  await page.getByRole('button', { name: 'Stop response' }).click();
  await expect(status).toHaveText('Response stopped.');
  await expect(log).not.toHaveAttribute('aria-busy', 'true');
});
