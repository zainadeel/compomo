import { expect, test, type Locator } from '@playwright/test';

// Native IME candidate windows aren't exposed by Playwright. Exercise both
// composition and the final Enter that can arrive just after compositionend.
async function confirmCandidate(input: Locator) {
  await expect(input).toBeFocused();
  const accepted = await input.evaluate(element =>
    [{ isComposing: true }, { keyCode: 229 }].map(init =>
      element.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
          composed: true,
          ...init,
        })
      )
    )
  );
  expect(accepted).toEqual([true, true]);
  await expect(input).toBeFocused();
}

test('confirming composition leaves the saved view draft open @cross-browser', async ({ page }) => {
  await page.goto('/table.html');
  const views = page.locator('#saved-views');
  await views.getByRole('combobox').click();
  await page.getByRole('button', { name: 'New view', exact: true }).click();
  const name = page.getByRole('dialog').getByRole('textbox', { name: 'Name' });
  await name.fill('東京');
  await confirmCandidate(name);
  await expect(views).toHaveJSProperty('eventLog', []);
  await name.press('Enter');
  await expect(views).toHaveJSProperty('eventLog', [{ type: 'create', name: '東京' }]);
});

test('confirming composition leaves the field picker open @cross-browser', async ({ page }) => {
  await page.goto('/data-search.html');
  const search = page.locator('#search');
  const input = search.getByRole('combobox');
  await input.press('/');
  await expect(search.getByRole('listbox')).toBeVisible();
  await confirmCandidate(input);
  await expect(search).toHaveJSProperty('selectedFieldIds', []);
  await input.press('Enter');
  await expect(search).toHaveJSProperty('selectedFieldIds', ['vehicleId']);
});

test('confirming composition keeps the active search result unselected @cross-browser', async ({
  page,
}) => {
  await page.goto('/selects.html');
  const select = page.locator('#searchable');
  await select.getByRole('combobox').click();
  const input = select.getByRole('searchbox');
  await input.fill('ch');
  await expect(select.getByRole('option')).toHaveCount(1);
  await confirmCandidate(input);
  await expect(select.getByRole('option')).toBeVisible();
  await input.press('Enter');
  await expect(select).toHaveJSProperty('value', 'cherry');
  await expect(select.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
});
