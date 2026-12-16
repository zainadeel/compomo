import { expect, test, type Page } from '@playwright/test';

const host = (page: Page) => page.locator('ds-gallery');
const button = (page: Page, name: string) => host(page).getByRole('button', { name, exact: true });
const surface = (page: Page) => host(page).getByRole('region', { name: 'Image viewer' });
const current = (page: Page, name: string) =>
  expect(host(page).getByRole('img', { name })).toBeVisible();
const picture =
  '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="100%" height="100%" fill="teal"/></svg>';
const open = async (page: Page) => {
  await page.locator('#opener').click();
  await current(page, 'Seal 026491');
};

test.describe('Gallery @cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/photo/*.svg', r =>
      r.fulfill({ contentType: 'image/svg+xml', body: picture })
    );
    await page.goto('/gallery.html');
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  });

  test('thumbnail opens fullscreen, contains focus and honors rejected navigation and dismissal', async ({
    page,
  }) => {
    await open(page);
    const g = host(page);
    const dialog = page.getByRole('dialog', { name: 'Seal tag' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription(/left and right arrows/);
    await expect(button(page, 'Close gallery')).toBeFocused();
    await expect(g).toContainText('2 of 3');
    // During the opening scale animation, height can round to its final size before width.
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box && { width: Math.round(box.width), height: Math.round(box.height) };
      })
      .toEqual(page.viewportSize());
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, 'Remove image')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(button(page, 'Close gallery')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(g).not.toHaveAttribute('data-request', 'dock');
    await g.evaluate(el => el.setAttribute('data-reject', ''));
    await button(page, 'Previous image').click();
    await expect(g).toHaveAttribute('data-request', 'dock');
    await page.keyboard.press('Escape');
    await expect(g).toHaveAttribute('data-reason', 'escape');
    await current(page, 'Seal 026491');
    await g.evaluate(el => el.removeAttribute('data-reject'));
    await button(page, 'Close gallery').click();
    await expect(g).toHaveAttribute('data-reason', 'close-button');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#opener')).toBeFocused();
    await expect(g.locator('img')).toHaveCount(0);
  });

  test('arrows navigate at fit and pan when zoomed, including at a pan limit', async ({ page }) => {
    await open(page);
    const g = host(page),
      frame = surface(page);
    await frame.press('+');
    await expect(g).toContainText('150%');
    await frame.press('ArrowRight');
    await frame.press('ArrowRight');
    await expect(button(page, 'Pan right')).toBeDisabled();
    await expect(g).not.toHaveAttribute('data-request', 'pallet');
    await button(page, 'Pan left').click();
    await frame.press('r');
    await expect(button(page, 'Save rotation')).toBeEnabled();
    await button(page, 'Save rotation').click();
    await expect(g).toHaveAttribute(
      'data-action',
      JSON.stringify({ id: 'seal', action: 'save-rotation', rotation: 270 })
    );
    await button(page, 'Download original').click();
    await expect(g).toHaveAttribute(
      'data-action',
      JSON.stringify({ id: 'seal', action: 'download' })
    );
    await button(page, 'Reset view').click();
    await expect(g).toContainText('100%');
    await frame.press('ArrowRight');
    await current(page, 'Eight boxes');
    await expect(frame).toBeFocused();
    await expect(button(page, 'Next image')).toBeDisabled();
    await expect(button(page, 'Remove image')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await current(page, 'Seal 026491');
    await expect(button(page, 'Save rotation')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('#opener')).toBeFocused();
  });

  test('owner rejects, locks, reorders, accepts removal, empties and replaces collection', async ({
    page,
  }) => {
    await open(page);
    const g = host(page);
    await button(page, 'Remove image').click();
    await expect(g).toHaveAttribute(
      'data-action',
      JSON.stringify({ id: 'seal', action: 'remove' })
    );
    await current(page, 'Seal 026491');
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [{ ...el.items[1], busy: 'remove' }, el.items[0]];
    });
    await expect(g).toContainText('1 of 2');
    await expect(g).toContainText('Removing image');
    await expect(button(page, 'Download original')).toBeDisabled();
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [{ ...el.items[0], busy: undefined, error: 'Removal failed' }, el.items[1]];
    });
    await expect(g).toContainText('Removal failed');
    await expect(button(page, 'Remove image')).toBeEnabled();
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [{ ...el.items[0], disabled: true, error: undefined }, el.items[1]];
    });
    await expect(button(page, 'Remove image')).toBeDisabled();
    await button(page, 'Rotate counterclockwise').click();
    await expect(button(page, 'Save rotation')).toBeDisabled();
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [{ ...el.items[0], disabled: false }, el.items[1]];
    });
    await expect(button(page, 'Save rotation')).toBeEnabled();
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = el.items.slice(1);
    });
    await current(page, 'Dock 14');
    await expect(g).toContainText('1 of 1');
    await expect(button(page, 'Reset view')).toBeDisabled();
    await expect(button(page, 'Previous image')).toBeDisabled();
    await expect(button(page, 'Next image')).toBeDisabled();
    await surface(page).focus();
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [];
    });
    await expect(g).toContainText('No images to review');
    await expect(g.getByRole('status')).toBeFocused();
    await expect(g.locator('img')).toHaveCount(0);
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [{ id: 'four', src: '/photo/new.svg', title: 'New delivery', alt: 'Replaced' }];
    });
    await current(page, 'Replaced');
  });

  test('active source only, late requests, failure, retry, close and reconnect', async ({
    page,
  }) => {
    const g = host(page);
    const urls: string[] = [];
    page.on('request', r => {
      if (r.url().includes('/photo/') && !r.url().includes('thumb')) urls.push(r.url());
    });
    let resume!: () => void;
    const hold = new Promise<void>(r => {
      resume = r;
    });
    await page.route('**/photo/slow.svg', async route => {
      await hold;
      await route.fulfill({ status: 404 }).catch(() => {});
    });
    const pending = page.waitForRequest('**/photo/slow.svg');
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = [
        { ...el.items[1], src: '/photo/slow.svg' },
        ...Array.from({ length: 200 }, (_, i) => ({
          id: String(i),
          src: '/photo/' + i + '.svg',
          title: 'Delivery ' + i,
          alt: 'Bay ' + i,
        })),
      ];
    });
    await page.locator('#opener').click();
    await pending;
    await expect(g).toContainText('Loading image');
    await button(page, 'Next image').click();
    await current(page, 'Bay 0');
    resume();
    expect(urls).toHaveLength(2);
    await page.route('**/photo/new.svg', r => r.fulfill({ status: 404 }), { times: 1 });
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.items = el.items.map(item =>
        item.id === '0' ? { ...item, src: '/photo/new.svg' } : item
      );
    });
    await expect(button(page, 'Retry')).toBeVisible();
    await button(page, 'Retry').click();
    await current(page, 'Bay 0');
    for (const id of ['4', '18']) {
      await g.evaluate((el: HTMLDsGalleryElement, id) => {
        const parent = el.parentElement!;
        el.remove();
        el.selectedId = id;
        parent.append(el);
      }, id);
      await current(page, 'Bay ' + id);
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(g.locator('img')).toHaveCount(1);
    }
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.open = false;
    });
    await expect(g.locator('img')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await g.evaluate((el: HTMLDsGalleryElement) => {
      el.open = true;
    });
    await current(page, 'Bay 18');
    await expect(g).toContainText('100%');
  });

  test.describe('narrow touch', () => {
    test.use({
      hasTouch: true,
      viewport: { width: 320, height: 640 },
      colorScheme: 'dark',
    });
    test('navigation swipes are distinct from vertical scrolling, pinch and panning', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('html').evaluate(el => (el.dataset.theme = 'dark'));
      await open(page);
      await expect(page.getByRole('dialog')).toHaveCSS('animation-name', 'none');
      // Dispatch on the gallery's gesture target. Synthetic pointer IDs cannot be captured by a real pan surface.
      const frame = host(page).locator('ds-image-pan-zoom');
      const swipe = async (dx: number, dy: number, multi = false) => {
        const options = {
          pointerType: 'touch',
          pointerId: 1,
          isPrimary: true,
          clientX: 210,
          clientY: 120,
        };
        await frame.dispatchEvent('pointerdown', options);
        if (multi)
          await frame.dispatchEvent('pointerdown', { ...options, pointerId: 2, isPrimary: false });
        await frame.dispatchEvent('pointerup', {
          ...options,
          clientX: 210 + dx,
          clientY: 120 + dy,
        });
      };
      await swipe(-100, 2, true);
      await swipe(-70, 130);
      await expect(host(page)).not.toHaveAttribute('data-request', 'pallet');
      await swipe(-100, 2);
      await current(page, 'Eight boxes');
      await button(page, 'Previous image').tap();
      await current(page, 'Seal 026491');
      await button(page, 'Zoom in').tap();
      await expect(host(page)).toContainText('150%');
      await swipe(-100, 2);
      await current(page, 'Seal 026491');
      await expect(button(page, 'Remove image')).toBeInViewport();
      expect(await page.getByRole('dialog').evaluate(d => d.scrollWidth)).toBe(320);
      await button(page, 'Close gallery').tap();
      await expect(page.locator('#opener')).toBeFocused();
    });
  });

  test('forced colors retain the toolbar boundary and keyboard navigation', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    test.skip(
      !(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)),
      'Forced colors unavailable'
    );
    await open(page);
    await expect(
      host(page).getByRole('group', { name: 'Image navigation' }).locator('..')
    ).toHaveCSS('border-top-style', 'solid');
    await button(page, 'Previous image').press('Enter');
    await current(page, 'Dock 14');
    await expect(surface(page)).toBeFocused();
  });
});
