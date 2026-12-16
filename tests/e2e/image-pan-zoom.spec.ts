import { expect, test, type Locator } from '@playwright/test';
import { expectDefiniteBounds, expectGeometryClose } from './rendered-geometry';

const getView = (viewer: Locator) =>
  viewer.evaluate(el => (el as HTMLDsImagePanZoomElement).getView());

test.describe('Image inspection @cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/(landscape|portrait|square)\.svg$/, route => {
      const url = route.request().url();
      const [width, height] = url.endsWith('landscape.svg')
        ? [2400, 1200]
        : url.endsWith('portrait.svg')
          ? [1200, 2400]
          : [2000, 2000];
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`,
      });
    });
    await page.goto('/image-pan-zoom.html');
    await expect(page.locator('#viewer').getByRole('button', { name: 'Zoom in' })).toBeEnabled();
  });

  test('fits and rotates, then clamps keyboard and toolbar commands', async ({ page }) => {
    const viewer = page.locator('#viewer');
    const viewport = viewer.getByRole('region');
    const image = viewer.getByRole('img', { name: 'Loading bay' });
    const box = await expectDefiniteBounds(viewport, { width: 480, label: 'image frame' });
    await expectDefiniteBounds(image, { width: 480, height: 240, label: 'fit' });
    const minus = await expectDefiniteBounds(viewer.getByRole('button', { name: 'Zoom out' }), {
      label: 'zoom out',
    });
    const plus = await expectDefiniteBounds(viewer.getByRole('button', { name: 'Zoom in' }), {
      label: 'zoom in',
    });
    expectGeometryClose(minus.y, plus.y, 'zoom controls share a row');
    await expect(viewer.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    await viewport.focus();
    await viewport.press('Control+=');
    expect((await getView(viewer)).zoom).toBe(1);
    await viewport.press('=');
    await expect(viewer.getByText('150%', { exact: true })).toBeVisible();
    await viewport.press('ArrowRight');
    await expect(viewer.getByRole('button', { name: 'Pan right' })).toBeDisabled();
    expect((await getView(viewer)).x).toBe(-120);
    await viewer.getByRole('button', { name: 'Pan left' }).click();
    expect((await getView(viewer)).x).toBe(0);
    await viewport.press('r');
    await expect(viewer.getByRole('status')).toContainText('90 degrees counterclockwise');
    await expect
      .poll(async () => (await image.boundingBox())?.height)
      .toBeCloseTo(box.height * 1.5, 0);
    await expect(viewer.getByRole('button', { name: 'Pan up' })).toBeEnabled();
    await expect(viewer.getByRole('button', { name: 'Pan left' })).toBeDisabled();
    await viewport.press('0');
    await expect(viewer.getByText('100%', { exact: true })).toBeVisible();
    await expect(viewport).toBeFocused();
    await viewer.evaluate(async el => {
      const viewer = el as HTMLDsImagePanZoomElement;
      for (let i = 0; i < 9; i++) await viewer.applyAction('zoom-in');
    });
    await expect(viewer.getByText('800%', { exact: true })).toBeVisible();
    await expect(viewer.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    await viewer.getByRole('button', { name: 'Reset view' }).click();
    await expect(viewport).toBeFocused();
    await expectDefiniteBounds(image, { width: 480, height: 240, label: 'reset' });
  });

  test('captures a drag outside the frame and releases it on removal', async ({ page }) => {
    const viewer = page.locator('#viewer');
    const viewport = viewer.getByRole('region');
    const box = await expectDefiniteBounds(viewport, { label: 'drag area', width: 480 });
    await viewport.press('=');
    await expect(viewer.getByText('150%', { exact: true })).toBeVisible();
    await viewport.evaluate(el =>
      el.addEventListener('gotpointercapture', event => {
        (el as HTMLElement).dataset.captured = String((event as PointerEvent).pointerId);
      })
    );
    await page.mouse.move(box.x + 200, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + 100);
    await expect(viewport).toHaveAttribute('data-captured', /\d+/);
    await page.mouse.move(box.x + box.width + 80, box.y + 100);
    await expect.poll(async () => (await getView(viewer)).x).toBe(120);
    await viewer.evaluate(el => {
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
    });
    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.up();
    expect((await getView(viewer)).x).toBe(120);
    await expect(viewport).toHaveCSS('cursor', 'grab');
    await viewer.evaluate(el => {
      (el as HTMLElement).style.width = '240px';
    });
    await expect.poll(async () => (await getView(viewer)).x).toBe(60);
    const image = await expectDefiniteBounds(viewer.getByRole('img'), {
      label: 'refitted',
      width: 360,
    });
    expectGeometryClose(image.x, box.x, 'left edge');
  });

  test('ignores superseded requests, recovers from errors and reconnects during load', async ({
    page,
  }) => {
    const viewer = page.locator('#viewer');
    const pending = Promise.withResolvers<void>();
    await page.route('**/pending.svg', async route => {
      await pending.promise;
      await route.fulfill({ status: 404 });
    });
    await viewer.getByRole('region').press('=');
    await viewer.evaluate(el => el.setAttribute('src', '/pending.svg'));
    await expect(viewer).toHaveAttribute('data-status', 'loading');
    await expect(viewer.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    const old = await viewer.locator('img').elementHandle();
    await viewer.evaluate(el => {
      const parent = el.parentElement!;
      el.remove();
      el.setAttribute('src', '/square.svg');
      parent.append(el);
    });
    await expect(viewer).toHaveAttribute('data-status', 'ready');
    expect(await old!.evaluate(el => el.isConnected)).toBe(false);
    pending.resolve();
    await old!.evaluate(el => el.dispatchEvent(new Event('error')));
    await expect(viewer.getByText('100%', { exact: true })).toBeVisible();
    const bounds = await expectDefiniteBounds(viewer.getByRole('img'), { label: 'square' });
    expectGeometryClose(bounds.width, bounds.height, 'square sides');
    await page.route('**/broken.svg', route => route.fulfill({ status: 404 }));
    await viewer.evaluate(el => el.setAttribute('src', '/broken.svg'));
    await expect(viewer.getByText('Image unavailable. Loading bay')).toBeVisible();
    await viewer.evaluate(el => el.setAttribute('src', '/portrait.svg'));
    await expect(viewer).toHaveAttribute('data-status', 'ready');
    await expect(viewer.getByRole('img')).toHaveAttribute('src', /portrait.svg/);
  });

  test('refits in a reopened modal without changing focus ownership', async ({ page }) => {
    const modal = page.locator('ds-modal');
    const viewer = modal.locator('ds-image-pan-zoom');
    for (const size of [700, 350]) {
      await page.setViewportSize({ width: size, height: 760 });
      await modal.evaluate(el => {
        (el as HTMLDsModalElement).open = true;
      });
      await expect(viewer.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
      await modal.locator('dialog').evaluate(async el => {
        await Promise.all(el.getAnimations().map(a => a.finished));
      });
      const frame = await expectDefiniteBounds(viewer.getByRole('region'), {
        label: 'modal frame',
      });
      await expect
        .poll(async () => (await viewer.getByRole('img').boundingBox())?.height)
        .toBeCloseTo(frame.height, 0);
      await viewer.getByRole('region').press('Escape');
      await expect(viewer).toBeHidden();
    }
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true, viewport: { width: 340, height: 680 }, reducedMotion: 'reduce' });
    test('leaves page scrolling and pinch zoom available and offers tap alternatives', async ({
      page,
    }) => {
      const viewer = page.locator('#viewer');
      const viewport = viewer.getByRole('region');
      await expect(viewport).toHaveCSS('touch-action', 'auto');
      await viewport.hover();
      await page.mouse.wheel(0, 100);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await viewer.getByRole('button', { name: 'Zoom in' }).tap();
      await expect(viewport).toHaveCSS('touch-action', /pinch-zoom/);
      await viewer.getByRole('button', { name: 'Pan right' }).tap();
      expect((await getView(viewer)).x).toBeLessThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(340);
    });
  });
});
