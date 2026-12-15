import { expect, test } from '@playwright/test';

test('keyboard and external selection focus tabs with quoted ids @cross-browser', async ({
  page,
}) => {
  await page.goto('/tab-group-backgrounds.html');
  const tabs = page.locator('#tabs');
  await tabs.evaluate((el: HTMLDsTabGroupElement) => {
    el.tabs = [
      { id: 'overview', label: 'Overview' },
      { id: 'a"b', label: 'Quoted' },
      { id: 'c"d', label: 'External' },
    ];
  });
  await tabs.getByRole('tab', { name: 'Overview' }).press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'Quoted', selected: true })).toBeFocused();
  await tabs.evaluate((el: HTMLDsTabGroupElement) => {
    el.value = 'c"d';
  });
  await expect(tabs.getByRole('tab', { name: 'External', selected: true })).toBeFocused();
});

for (const [url, selector, prop, key] of [
  ['/', '#nav', 'tabs', 'ArrowRight'],
  ['/bar-page-title.html', '#wide-header', 'sections', 'ArrowRight'],
  ['/panel-sub-nav.html', '#sub-nav', 'items', 'ArrowDown'],
] as const) {
  test(`${prop} in ${selector} accept quoted ids during arrow navigation @cross-browser`, async ({
    page,
  }) => {
    await page.goto(url);
    const owner = page.locator(selector);
    await owner.getByRole('tab').first().waitFor();
    await owner.evaluate((element, prop) => {
      // The BarNav fixture otherwise hides tabs for routes outside this test's choices.
      if (prop === 'tabs') (element as HTMLDsBarNavElement).currentUrl = '';
      Object.assign(element, {
        [prop]: [
          { id: 'one', label: 'First', panelId: 'overview-panel' },
          { id: 'two"wide', label: 'Second', panelId: 'settings-panel' },
        ],
        value: 'one',
      });
    }, prop);
    await owner.getByRole('tab', { name: 'First' }).press(key);
    await expect(owner.getByRole('tab', { name: 'Second' })).toBeFocused();
  });
}
