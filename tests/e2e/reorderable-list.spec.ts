import { expect, test, type Page, type Locator } from '@playwright/test';
import { expectDefiniteBounds } from './rendered-geometry';

const list = (page: Page) => page.locator('ds-reorderable-list');
const handle = (page: Page, name = 'Pickup') =>
  page.getByRole('button', { name: 'Reorder ' + name });
const rows = (page: Page) => list(page).getByRole('listitem');

async function centre(locator: Locator) {
  const box = await expectDefiniteBounds(locator, { label: 'handle' });
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page) {
  const start = await centre(handle(page));
  const end = await centre(handle(page, 'Deliver'));
  await page.mouse.move(start.x, start.y);
  await handle(page).evaluate(button =>
    button.addEventListener(
      'pointerdown',
      event => {
        (button as HTMLElement).dataset.pointer = String((event as PointerEvent).pointerId);
      },
      { once: true }
    )
  );
  await page.mouse.down();
  await page.mouse.move(end.x, end.y + 10, { steps: 5 });
  await expect(list(page).locator('.dragging')).toHaveCount(1);
}

async function edit(page: Page) {
  await page.locator('ds-input input').fill('Terminal');
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'West' }).click();
  await page.getByRole('checkbox').click();
  await expect(page.getByRole('checkbox')).toBeChecked();
}

async function retained(page: Page) {
  await expect(page.locator('stop-editor')).toHaveJSProperty('mounts', 1);
  await expect(page.locator('ds-input input')).toHaveValue('Terminal');
  await expect(page.locator('ds-select')).toHaveJSProperty('value', 'west');
  await expect(page.getByRole('checkbox')).toBeChecked();
  await expect(list(page)).not.toHaveAttribute('data-edited', /.*/);
}

test.describe('ReorderableList @cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/reorderable-list.html');
    await expect(handle(page)).toBeVisible();
  });

  test('drag uses the mounted editor, bounds travel and preserves focus, selection and validity', async ({
    page,
  }) => {
    await edit(page);
    const field = page.getByRole('textbox', { name: 'Instructions' });
    await field.fill('Leave at reception');
    await field.evaluate((el: HTMLInputElement) => {
      el.setSelectionRange(2, 6);
      el.setCustomValidity('Confirm the address');
    });
    await drag(page);
    await page.mouse.move(310, 680);
    const frame = await expectDefiniteBounds(list(page), { label: 'list' });
    const preview = await expectDefiniteBounds(list(page).locator('.dragging .surface'), {
      label: 'drag preview',
    });
    expect(preview.y + preview.height).toBeLessThanOrEqual(frame.y + frame.height + 1);
    await expect(rows(page).last()).toHaveClass(/after/);
    await expect(page.locator('stop-editor')).toHaveCount(1);
    await page.mouse.up();
    await expect(rows(page).last().locator('button.handle')).toHaveAccessibleName('Reorder Pickup');
    await expect(field).toBeFocused();
    await expect(field).toHaveJSProperty('selectionStart', 2);
    await expect(field).toHaveJSProperty('selectionEnd', 6);
    await expect(field).toHaveJSProperty('validationMessage', 'Confirm the address');
    await expect(list(page)).toHaveAttribute('data-count', '1');
    await expect(list(page).locator('.actions')).toHaveCount(0);
    await retained(page);
  });

  test('keyboard moves respect limits, cancellation, DOM order and owner rejection', async ({
    page,
  }) => {
    await edit(page);
    const button = handle(page);
    const live = list(page).getByRole('status');
    await button.press('Alt+ArrowUp');
    await expect(live).toHaveText('Already first.');
    await button.press('Space');
    await button.press('End');
    await expect(live).toContainText('Last position');
    await button.press('Escape');
    await expect(live).toHaveText('Move cancelled.');
    await expect(list(page)).not.toHaveAttribute('data-count', /.*/);
    await button.press('Enter');
    await button.press('ArrowDown');
    await button.press('Enter');
    await expect(rows(page).nth(1).locator('.handle')).toHaveAccessibleName('Reorder Pickup');
    await expect(button).toBeFocused();
    await button.press('Alt+ArrowDown');
    await expect(rows(page).last().locator('.handle')).toHaveAccessibleName('Reorder Pickup');
    await expect(button).toBeFocused();
    await button.press('Alt+ArrowDown');
    await expect(live).toHaveText('Already last.');
    await list(page).evaluate(el => el.setAttribute('data-reject', ''));
    await button.press('Alt+ArrowUp');
    await expect(list(page)).toHaveAttribute('data-count', '3');
    const detail = JSON.parse((await list(page).getAttribute('data-proposal'))!);
    expect(detail).toMatchObject({
      id: 'a',
      fromIndex: 2,
      toIndex: 1,
      items: [{ id: 'b' }, { id: 'a' }, { id: 'c' }],
    });
    await expect(rows(page).last().locator('.handle')).toHaveAccessibleName('Reorder Pickup');
    await retained(page);
  });

  test('two keyboard steps before repaint follow the same ID', async ({ page }) => {
    const button = handle(page);
    await button.focus();
    await button.evaluate(el => {
      // An accepting owner can replace items before Stencil patches the keyed rows.
      for (let i = 0; i < 2; i++)
        el.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowDown',
            altKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
    });
    await expect(list(page)).toHaveAttribute('data-count', '2');
    const proposal = JSON.parse((await list(page).getAttribute('data-proposal'))!);
    expect(proposal).toMatchObject({
      id: 'a',
      fromIndex: 1,
      toIndex: 2,
      items: [{ id: 'b' }, { id: 'c' }, { id: 'a' }],
    });
    await expect(rows(page).last().locator('.handle')).toHaveAccessibleName('Reorder Pickup');
    await expect(button).toBeFocused();
  });

  test('an owner replacement during confirmation invalidates the pending move', async ({
    page,
  }) => {
    await handle(page).press('Space');
    await handle(page).press('End');
    await expect(list(page).getByRole('status')).toContainText('Last position');
    await list(page).evaluate((host: HTMLDsReorderableListElement) => {
      host.addEventListener(
        'click',
        () => {
          host.items = [...host.items].reverse();
        },
        { capture: true, once: true }
      );
    });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(list(page)).not.toHaveAttribute('data-count', /.*/);
    await expect(list(page).getByRole('status')).toHaveText('Move cancelled.');
    await expect(rows(page).first().locator('.handle')).toHaveAccessibleName('Reorder Deliver');
  });

  test('an owner replacement at pointer down invalidates the old handle', async ({ page }) => {
    const start = await centre(handle(page));
    const end = await centre(handle(page, 'Deliver'));
    await list(page).evaluate((host: HTMLDsReorderableListElement) => {
      host.addEventListener(
        'pointerdown',
        () => {
          host.items = [...host.items].reverse();
        },
        { capture: true, once: true }
      );
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await expect(rows(page).first().locator('.handle')).toHaveAccessibleName('Reorder Deliver');
    await page.mouse.move(end.x, end.y + 10, { steps: 5 });
    await page.mouse.up();
    await expect(list(page)).not.toHaveAttribute('data-count', /.*/);
    await expect(list(page).locator('.actions,.dragging')).toHaveCount(0);
  });

  test('changing permissions, empty and single lists leave content under owner control', async ({
    page,
  }) => {
    const el = list(page);
    await handle(page).click();
    await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
    await el.evaluate((host: HTMLDsReorderableListElement) => (host.disabled = true));
    await expect(handle(page)).toBeDisabled();
    await expect(el.locator('.actions')).toHaveCount(0);
    await el.evaluate((host: HTMLDsReorderableListElement) => (host.readOnly = true));
    await expect(el.locator('.handle')).toHaveCount(0);
    await expect(page.locator('ds-input input')).toBeEditable();
    await el.evaluate((host: HTMLDsReorderableListElement) => {
      host.disabled = host.readOnly = false;
      host.items = host.items.slice(0, 1);
    });
    await expect(handle(page)).toBeDisabled();
    await el.evaluate((host: HTMLDsReorderableListElement) => (host.items = []));
    await expect(rows(page)).toHaveCount(0);
    await expect(el).not.toHaveAttribute('data-count', /.*/);
  });

  for (const cause of [
    'escape',
    'pointercancel',
    'replacement',
    'removal',
    'slot',
    'disconnect',
  ] as const) {
    test('abandons a captured drag on ' + cause, async ({ page }) => {
      const el = list(page);
      await drag(page);
      if (cause === 'escape') await page.keyboard.press('Escape');
      else if (cause === 'pointercancel')
        await handle(page).dispatchEvent('pointercancel', {
          pointerId: Number(await handle(page).getAttribute('data-pointer')),
        });
      else
        await el.evaluate((host: HTMLDsReorderableListElement, reason) => {
          if (reason === 'replacement') host.items = [...host.items].reverse();
          if (reason === 'removal') host.items = host.items.slice(1);
          if (reason === 'slot') host.querySelector('stop-editor')!.remove();
          if (reason === 'disconnect') {
            const parent = host.parentElement!;
            host.remove();
            parent.prepend(host);
          }
        }, cause);
      await expect(el.locator('.selected,.after,.before')).toHaveCount(0);
      await page.mouse.up();
      await expect(el.locator('.surface[style*="translate"]')).toHaveCount(0);
      await expect(el).not.toHaveAttribute('data-count', /.*/);
      if (cause === 'disconnect') {
        await drag(page);
        await page.mouse.up();
        await expect(el).toHaveAttribute('data-count', '1');
      }
    });
  }

  test('forced colors preserve the focus ring and insertion marker', async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    test.skip(
      !(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)),
      browserName + ' does not emulate forced colors'
    );
    await handle(page).press('Space');
    await handle(page).press('ArrowDown');
    await expect(handle(page)).toHaveCSS('outline-style', 'solid');
    const marker = list(page).locator('.after');
    await expect(marker).toHaveCount(1);
    expect(await marker.evaluate(el => getComputedStyle(el, '::after').outlineStyle)).toBe('solid');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(handle(page)).toBeFocused();
    await expect(marker).toHaveCount(0);
    await expect(list(page)).not.toHaveAttribute('data-count', /.*/);
  });

  test('autoscrolls a constrained parent with a stationary pointer', async ({ page }) => {
    const main = page.locator('main');
    await main.evaluate(el => {
      el.style.height = '200px';
      el.style.overflow = 'auto';
      const host = el.querySelector('ds-reorderable-list')!;
      const added = Array.from({ length: 8 }, (_, i) => ({ id: 'row' + i, label: 'Visit ' + i }));
      for (const item of added) {
        const child = document.createElement('div');
        child.slot = item.id;
        child.textContent = item.label;
        host.append(child);
      }
      host.items = [...host.items, ...added];
    });
    await expect(rows(page)).toHaveCount(11);
    const start = await centre(handle(page));
    const box = await expectDefiniteBounds(main, { label: 'scroll parent' });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, box.y + box.height + 100);
    await expect.poll(() => main.evaluate(el => el.scrollTop)).toBeGreaterThan(300);
    await expect(rows(page).last()).toHaveClass(/after/);
    await page.mouse.up();
    await expect(rows(page).last().locator('.handle')).toHaveAccessibleName('Reorder Pickup');
  });

  test.describe('narrow touch', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' });
    test('supports tap controls with no drag or horizontal overflow', async ({ page }) => {
      await edit(page);
      await handle(page).tap();
      await expect(page.getByRole('button', { name: 'Move Pickup up' })).toBeDisabled();
      await page.getByRole('button', { name: 'Move Pickup down' }).tap();
      await expect(page.getByText('Position 2 of 3', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      const done = page.getByRole('button', { name: 'Done' });
      const cancel = page.getByRole('button', { name: 'Cancel' });
      expect((await centre(done)).y).toBeCloseTo((await centre(cancel)).y, 0);
      await done.tap();
      await expect(rows(page).nth(1).locator('.handle')).toHaveAccessibleName('Reorder Pickup');
      await retained(page);
    });

    test('touch drag uses pointer capture @chromium-only', async ({ page }) => {
      await edit(page);
      const session = await page.context().newCDPSession(page);
      const start = await centre(handle(page));
      const end = await centre(handle(page, 'Deliver'));
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...end, y: end.y + 8 }],
      });
      await expect(rows(page).last()).toHaveClass(/after/);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(rows(page).last().locator('.handle')).toHaveAccessibleName('Reorder Pickup');
      await retained(page);
    });
  });
});
