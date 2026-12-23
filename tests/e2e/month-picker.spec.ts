import { expect, test, type Page } from '@playwright/test';
import { expectSelectionPaint } from './selection-paint';

const picker = (page: Page) => page.locator('form ds-month-picker');
const cell = (page: Page, name: string) =>
  picker(page).getByRole('gridcell', { name, exact: true });
const button = (page: Page, name: string) => picker(page).getByRole('button', { name });
const data = (page: Page) =>
  page.locator('form').evaluate((el: HTMLFormElement) => new FormData(el).get('billing'));
const valid = (page: Page) =>
  page.locator('form').evaluate((el: HTMLFormElement) => el.checkValidity());

test.describe('MonthPicker @cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/month-picker.html');
    await expect(picker(page).getByRole('grid')).toHaveAccessibleName('Billing period 2026');
  });

  test('field focus, bounded keyboard movement, selection, clearing and reset', async ({
    page,
  }) => {
    const nov = cell(page, 'November 2026');
    await page.getByText('Billing period', { exact: true }).click();
    await expect(nov).toBeFocused();
    await expect(nov).toHaveAttribute('aria-selected', 'true');
    await expect(picker(page).locator('[role=gridcell][tabindex="0"]')).toHaveCount(1);
    for (const [key, name] of [
      ['Home', 'October 2026'],
      ['End', 'December 2026'],
      ['ArrowUp', 'September 2026'],
      ['ArrowDown', 'December 2026'],
      ['ArrowRight', 'January 2027'],
      ['PageUp', 'January 2026'],
      ['PageUp', 'November 2025'],
      ['ArrowLeft', 'November 2025'],
    ]) {
      await page.keyboard.press(key);
      await expect(cell(page, name)).toBeFocused();
    }
    await expect(button(page, 'Previous year')).toBeDisabled();
    await expect(cell(page, 'October 2025')).toBeDisabled();
    expect(await data(page)).toBe('2026-11');
    await page.keyboard.press('Enter');
    await expect(picker(page)).toHaveAttribute('data-change', '2025-11');
    expect(await data(page)).toBe('2025-11');
    await button(page, 'Clear').click();
    await expect(picker(page)).toHaveAttribute('data-change', '');
    expect(await data(page)).toBe('');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(nov).toHaveAttribute('aria-selected', 'true');
    await expect(picker(page)).toHaveAttribute('data-change', '');
    expect(await data(page)).toBe('2026-11');
  });

  test('a start is not submittable, previews stay provisional and cross-year endpoints sort', async ({
    page,
  }) => {
    const host = picker(page);
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.selectionMode = 'range';
      el.value = 'range:2026-11/2026-12';
    });
    const grid = host.getByRole('grid');
    await expect(cell(page, 'December 2026')).toHaveAttribute('aria-selected', 'true');
    const width = (await grid.boundingBox())!.width;
    await cell(page, 'December 2026').click();
    await expect(host).toHaveAttribute('data-change', 'range:2026-12/');
    expect(await data(page)).toBeNull();
    expect(await valid(page)).toBe(false);
    await expect(host.getByRole('grid')).toHaveAccessibleDescription('Choose an end month.');
    expect((await grid.boundingBox())!.width).toBe(width);
    await cell(page, 'September 2026').hover();
    await expect(cell(page, 'October 2026')).toHaveClass(/preview/);
    await expect(cell(page, 'October 2026')).toHaveAttribute('aria-selected', 'false');
    await cell(page, 'December 2026').press('ArrowRight');
    await expect(cell(page, 'January 2027')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(cell(page, 'January 2027')).toHaveClass(/preview/);
    await page.keyboard.press('Space');
    await expect(host).toHaveAttribute('data-change', 'range:2026-12/2027-02');
    expect(await data(page)).toBe('range:2026-12/2027-02');
    expect(await valid(page)).toBe(true);
    await expect(cell(page, 'January 2027')).toHaveAttribute('aria-selected', 'true');
    await expect(cell(page, 'April 2027')).toBeDisabled();
    await expect(button(page, 'Next year')).toBeDisabled();
    await cell(page, 'March 2027').click();
    await button(page, 'Previous year').click();
    await cell(page, 'November 2026').click();
    await expect(host).toHaveAttribute('data-change', 'range:2026-11/2027-03');
    await cell(page, 'April 2026').click();
    await cell(page, 'April 2026').click();
    expect(await data(page)).toBe('range:2026-04/2026-04');
  });

  test('external values replace drafts and new limits constrain form state', async ({ page }) => {
    const host = picker(page);
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.selectionMode = 'range';
      el.value = 'range:2025-12/';
    });
    await expect(cell(page, 'December 2025')).toHaveAttribute('aria-selected', 'true');
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.value = 'range:2027-02/2026-10';
    });
    await expect(cell(page, 'October 2026')).toHaveAttribute('aria-selected', 'true');
    expect(await data(page)).toBe('range:2026-10/2027-02');
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.max = '2026-12';
    });
    expect(await valid(page)).toBe(false);
    expect(await data(page)).toBeNull();
    await expect(button(page, 'Next year')).toBeDisabled();
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.value = '';
      el.required = true;
      el.requiredMessage = 'Pick a period.';
    });
    expect(await valid(page)).toBe(false);
    await expect(host.getByRole('grid')).toHaveAccessibleDescription('Pick a period.');
    await expect(host).not.toHaveAttribute('data-change', /.*/);
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.value = 'range:2026-08/2026-09';
    });
    await expect(button(page, 'Clear')).toBeDisabled();
    expect(await valid(page)).toBe(true);
  });

  // Values outside min and max are rejected rather than selected, so a selected
  // month is unavailable only while the whole picker is inactive.
  test('selected months are brand colored only while they are available', async ({ page }) => {
    const host = picker(page);
    const select = (selectionMode: 'single' | 'range', value: string, disabled: boolean) =>
      host.evaluate(
        (el: HTMLDsMonthPickerElement, next) => {
          el.selectionMode = next.selectionMode;
          el.value = next.value;
          el.disabled = next.disabled;
        },
        { selectionMode, value, disabled }
      );
    // Keep the pointer off the months so hover washes cannot mask the resting paint.
    await page.mouse.move(0, 0);

    for (const theme of ['light', 'dark']) {
      await page.locator('html').evaluate((element, value) => {
        element.setAttribute('data-theme', value);
      }, theme);

      for (const disabled of [false, true]) {
        const edge = disabled ? 'inactive' : 'brand-edge';
        await select('range', 'range:2026-03/2026-05', disabled);
        await expectSelectionPaint(cell(page, 'March 2026'), edge, `${theme} range start`);
        await expectSelectionPaint(
          cell(page, 'April 2026'),
          disabled ? 'inactive' : 'brand',
          `${theme} inside range`
        );
        await expectSelectionPaint(cell(page, 'May 2026'), edge, `${theme} range end`);

        await select('single', '2026-06', disabled);
        await expectSelectionPaint(cell(page, 'June 2026'), edge, `${theme} single`);
      }
    }
  });

  test('invalid submission targets the grid and the focus ring stays visible on a selected month', async ({
    page,
  }) => {
    const host = picker(page);
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.selectionMode = 'range';
      el.value = 'range:2026-11/';
    });
    const nov = cell(page, 'November 2026');
    await expect(nov).toHaveAttribute('aria-selected', 'true');
    expect(
      await page.locator('form').evaluate((form: HTMLFormElement) => form.reportValidity())
    ).toBe(false);
    await expect(nov).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(cell(page, 'October 2026')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(nov).toBeFocused();
    await expect(nov).toHaveCSS('outline-style', 'solid');
    await expect(nov).toHaveCSS(
      'outline-color',
      await nov.evaluate(el => getComputedStyle(el).backgroundColor)
    );
  });

  test('rapid keys commit the latest month before the next render', async ({ page }) => {
    const host = picker(page);
    await cell(page, 'November 2026').focus();
    await host.evaluate(el => {
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) {
        el.querySelector('[role=gridcell]:focus')!.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        );
      }
    });
    await expect(host).toHaveAttribute('data-change', '2027-02');
    await expect(cell(page, 'February 2027')).toBeFocused();
  });

  test('preserves focus and selected state when colors are forced', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await cell(page, 'October 2026').press('ArrowRight');
    const selected = cell(page, 'November 2026');
    await expect(selected).toBeFocused();
    await expect(selected).toHaveCSS('outline-style', 'solid');
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    if (await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) {
      expect(await selected.evaluate(e => getComputedStyle(e, '::before').outlineStyle)).toBe(
        'solid'
      );
    }
  });

  test('read-only periods can be inspected without edits, disabled omits submission', async ({
    page,
  }) => {
    const host = picker(page);
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.readOnly = true;
    });
    await expect(host.getByRole('grid')).toHaveAttribute('aria-readonly', 'true');
    await cell(page, 'October 2026').click();
    await cell(page, 'July 2026').press('Enter');
    await expect(button(page, 'Clear')).toBeDisabled();
    await expect(host).not.toHaveAttribute('data-change', /.*/);
    expect(await data(page)).toBe('2026-11');
    await host.evaluate((el: HTMLDsMonthPickerElement) => {
      el.disabled = true;
    });
    await expect(host.locator('button:enabled')).toHaveCount(0);
    expect(await data(page)).toBeNull();
  });

  test('anchored picker remembers focus across Escape without committing the highlighted month', async ({
    page,
  }) => {
    const trigger = page.getByRole('button', { name: 'Report month' });
    const dialog = page.getByRole('dialog', { name: 'Choose report month' });
    await trigger.press('Enter');
    const may = dialog.getByRole('gridcell', { name: 'May 2026' });
    const june = dialog.getByRole('gridcell', { name: 'June 2026' });
    await expect(may).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(june).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(dialog).toBeHidden();
    await trigger.click();
    await expect(june).toBeFocused();
    await expect(may).toHaveAttribute('aria-selected', 'true');
    await expect(june).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('Enter');
    const committed = page.getByRole('button', { name: '2026-06' });
    await expect(committed).toBeFocused();
    await expect(dialog).toBeHidden();
    await committed.click();
    await expect(june).toBeFocused();
    await expect(june).toHaveAttribute('aria-selected', 'true');
    await dialog.getByRole('gridcell', { name: 'July 2026' }).click();
    const july = page.getByRole('button', { name: '2026-07' });
    await expect(july).toBeFocused();
    await july.click();
    await expect(dialog.getByRole('gridcell', { name: 'July 2026' })).toBeFocused();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(dialog).toBeHidden();
  });

  test.describe('narrow touch layout', () => {
    test.use({
      viewport: { width: 320, height: 660 },
      hasTouch: true,
      timezoneId: 'America/Los_Angeles',
    });
    test('localized labels and year changes keep month values in local and UTC time', async ({
      page,
    }) => {
      const host = picker(page);
      await host.evaluate((el: HTMLDsMonthPickerElement) => {
        el.locale = 'fr-FR';
        el.value = '2026-01';
      });
      await expect(cell(page, 'janvier 2026')).toHaveAttribute('aria-selected', 'true');
      await cell(page, 'février 2026').tap();
      expect(await data(page)).toBe('2026-02');
      await button(page, 'Next year').tap();
      await cell(page, 'janvier 2027').tap();
      expect(await data(page)).toBe('2027-01');
      await page.getByRole('button', { name: 'Report month' }).tap();
      await expect(
        page.getByRole('dialog').getByRole('gridcell', { name: 'May 2026' })
      ).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320
      );
    });
  });
});
