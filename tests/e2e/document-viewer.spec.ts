import { expect, test, type Page } from '@playwright/test';
import { expectDefiniteBounds } from './rendered-geometry';

const host = (page: Page) => page.locator('ds-document-viewer');
const select = (page: Page, id: string) =>
  host(page).evaluate((el: HTMLDsDocumentViewerElement, id) => {
    el.selectedId = id;
  }, id);
async function choose(page: Page, name: string) {
  await host(page).getByRole('combobox').click();
  await page.getByRole('option', { name }).click();
}
const title = (page: Page, text = 'Freight manifest') =>
  host(page).getByText(text, { exact: true });
const ready = async (page: Page) => expect(title(page)).toBeVisible({ timeout: 12000 });
const button = (page: Page, name: string) => host(page).getByRole('button', { name });
const image = (page: Page) => host(page).getByRole('img', { name: 'Label for bay C14' });
async function stopped(page: Page, count: number) {
  await expect(host(page)).toHaveAttribute('data-stopped', String(count));
  await expect(host(page).locator('canvas')).toHaveCount(0);
}

test.describe('DocumentViewer @cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/document-viewer.html');
    await expect(image(page)).toBeVisible();
  });

  test('controlled selection, lazy worker, real PDF text and page pixels, original download and image reset', async ({
    page,
  }) => {
    const viewer = host(page);
    await button(page, 'Zoom in').click();
    await expect(viewer).toHaveAttribute('data-view', /"zoom":1.5/);
    await viewer.evaluate(el => el.setAttribute('data-reject', ''));
    await choose(page, 'Freight manifest.pdf');
    await expect(viewer).toHaveAttribute('data-selection', 'manifest');
    await expect(viewer.getByRole('combobox')).toContainText('Dispatch label.svg');
    await expect(viewer).toHaveAttribute('data-loads', '0');
    await viewer.evaluate(el => el.removeAttribute('data-reject'));
    await choose(page, 'Freight manifest.pdf');
    await ready(page);
    await expect(viewer).toHaveAttribute('data-started', '1');
    await expect(viewer.getByRole('status')).toContainText('Page 1 of 2');
    await expect(button(page, 'Previous page')).toBeDisabled();
    const canvas = viewer.locator('canvas');
    const before = await expectDefiniteBounds(canvas, { label: 'PDF page 1' });
    const pixels = await canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext('2d')!;
      return [1, el.height - 2].map(y => Array.from(ctx.getImageData(1, y, 1, 1).data));
    });
    expect(pixels[0]).not.toEqual(pixels[1]);
    const text = await expectDefiniteBounds(title(page), { label: 'selectable document heading' });
    await page.mouse.move(text.x + 1, text.y + text.height / 2);
    await page.mouse.down();
    await page.mouse.move(text.x + text.width - 1, text.y + text.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.toString()))
      .toContain('Freight manifest');
    await button(page, 'Next page').press('Enter');
    await expect(title(page, 'Delivery instructions')).toBeVisible();
    await expect(button(page, 'Next page')).toBeDisabled();
    await expect(
      viewer.getByRole('region', { name: 'Freight manifest.pdf, page 2' })
    ).toBeFocused();
    await expect(title(page)).toHaveCount(0);
    await button(page, 'Zoom in').press('Space');
    await expect(viewer.getByRole('status')).toContainText('150%');
    expect((await expectDefiniteBounds(canvas, { label: 'enlarged page' })).width).toBeGreaterThan(
      before.width
    );
    await button(page, 'Rotate counterclockwise').click();
    await expect(viewer).toHaveAttribute('data-view', /"rotation":270/);
    await expect(title(page, 'Delivery instructions')).toBeVisible();
    const rotated = await expectDefiniteBounds(canvas, { label: 'rotated page' });
    const heading = await expectDefiniteBounds(title(page, 'Delivery instructions'), {
      label: 'rotated text',
    });
    expect(rotated.width).toBeGreaterThan(rotated.height);
    expect(heading.height).toBeGreaterThan(heading.width);
    expect(heading.y).toBeGreaterThanOrEqual(rotated.y - 1);
    expect(heading.y + heading.height).toBeLessThanOrEqual(rotated.y + rotated.height + 1);
    await button(page, 'Download original').click();
    await expect(viewer).toHaveAttribute('data-download', 'manifest');
    await button(page, 'Reset view').click();
    await expect(viewer.getByRole('status')).toContainText('zoom 100%, rotation 0');
    await button(page, 'Previous page').click();
    await ready(page);
    await choose(page, 'Dispatch label.svg');
    await expect(image(page)).toBeVisible();
    await stopped(page, 1);
    await select(page, 'manifest');
    await ready(page);
    await expect(viewer).toHaveAttribute('data-started', '2');
  });

  test('forced colors preserve the printed page and system control colors', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    test.skip(
      !(await page.evaluate(
        () =>
          matchMedia('(forced-colors: active)').matches &&
          CSS.supports('forced-color-adjust', 'auto')
      )),
      'Forced colors unavailable'
    );
    await select(page, 'manifest');
    await ready(page);
    const viewer = host(page);
    await expect(button(page, 'Next page')).toHaveCSS('forced-color-adjust', 'auto');
    const sheet = viewer.locator('.sheet');
    const preview = await sheet.screenshot();
    await viewer.locator('.page-text').evaluate((el: HTMLElement) => {
      el.style.visibility = 'hidden';
    });
    expect(preview.equals(await sheet.screenshot())).toBe(true);
  });

  test('missing, unsupported and unsafe files do not load PDF code', async ({ page }) => {
    const viewer = host(page);
    await select(page, 'notes');
    await expect(viewer).toContainText('Preview unavailable');
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.pdf = undefined;
      el.selectedId = 'manifest';
    });
    await expect(viewer).toContainText('PDF viewing is not configured');
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.files = [{ ...el.files[0], src: 'javascript:void(0)' }];
      el.selectedId = 'label';
    });
    await expect(viewer).toContainText('Could not open');
    await expect(viewer.locator('img')).toHaveCount(0);
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.files = [];
    });
    await expect(viewer).toContainText('No documents');
    await expect(viewer).toHaveAttribute('data-loads', '0');
  });

  for (const fault of ['corrupt', 'forbidden'] as const) {
    test(fault + ' PDF releases the worker and can be retried', async ({ page }) => {
      await page.route(
        '**/manifest.pdf',
        route =>
          route.fulfill({
            status: fault === 'corrupt' ? 200 : 403,
            contentType: 'application/pdf',
            body: 'broken',
          }),
        { times: 1 }
      );
      await select(page, 'manifest');
      await expect(host(page)).toContainText('Could not open', { timeout: 10000 });
      await stopped(page, 1);
      await button(page, 'Retry').press('Enter');
      await ready(page);
      await expect(host(page)).toHaveAttribute('data-started', '2');
    });
  }

  test('switching away while the renderer imports prevents a late worker', async ({ page }) => {
    const viewer = host(page);
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      const options = el.pdf!;
      el.pdf = {
        ...options,
        load: async () => {
          el.dataset.waiting = 'true';
          await new Promise<void>(resolve =>
            el.addEventListener('resume', () => resolve(), { once: true })
          );
          const module = await options.load();
          el.dataset.resumed = 'true';
          return module;
        },
      };
      el.selectedId = 'manifest';
    });
    await expect(viewer).toHaveAttribute('data-waiting', 'true');
    await expect(viewer.getByRole('status')).toContainText('Loading page');
    await select(page, 'label');
    await expect(image(page)).toBeVisible();
    await viewer.dispatchEvent('resume');
    await expect(viewer).toHaveAttribute('data-resumed', 'true');
    await expect(viewer).toHaveAttribute('data-started', '0');
    await expect(image(page)).toBeVisible();
  });

  test('replacement during fetch, closing, disconnect and removal release each session', async ({
    page,
  }) => {
    const viewer = host(page);
    let resume!: () => void;
    const gate = new Promise<void>(r => {
      resume = r;
    });
    await page.route('**/slow.pdf', async route => {
      await gate;
      await route.fulfill({ status: 404 }).catch(() => {});
    });
    const waiting = page.waitForRequest('**/slow.pdf');
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.files = [...el.files, { ...el.files[1], id: 'slow', src: '/slow.pdf' }];
      el.selectedId = 'slow';
    });
    await waiting;
    await select(page, 'manifest');
    await ready(page);
    resume();
    await expect(viewer).toHaveAttribute('data-stopped', '1');
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.open = false;
    });
    await stopped(page, 2);
    await expect(viewer).toBeHidden();
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.open = true;
    });
    await ready(page);
    await viewer.evaluate(el => {
      const parent = el.parentNode!;
      el.remove();
      parent.appendChild(el);
    });
    await ready(page);
    await expect(viewer).toHaveAttribute('data-stopped', '3');
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.files = el.files.slice(0, 1);
    });
    await stopped(page, 4);
    await expect(viewer).toContainText('Choose a document');
    await choose(page, 'Dispatch label.svg');
    await expect(image(page)).toBeVisible();
  });

  test('replacing a PDF URL under the same ID invalidates the old page', async ({ page }) => {
    const viewer = host(page);
    await select(page, 'manifest');
    await ready(page);
    await button(page, 'Next page').click();
    await expect(title(page, 'Delivery instructions')).toBeVisible();
    await viewer.evaluate((el: HTMLDsDocumentViewerElement) => {
      el.files = el.files.map(f =>
        f.id === 'manifest' ? { ...f, src: f.src + '?revision=2' } : f
      );
    });
    await ready(page);
    await expect(viewer).toHaveAttribute('data-stopped', '1');
    await expect(viewer).toHaveAttribute('data-started', '2');
    await expect(title(page, 'Delivery instructions')).toHaveCount(0);
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true });
    test('narrow viewport, rapid zoom, rotation and resize retain one readable page', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 760 });
      await select(page, 'manifest');
      await ready(page);
      for (const name of ['Next page', 'Zoom in', 'Rotate counterclockwise', 'Zoom in'])
        await button(page, name).tap();
      await expect(title(page, 'Delivery instructions')).toBeVisible();
      await expect(host(page).locator('canvas')).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      const old = await expectDefiniteBounds(host(page).locator('canvas'), {
        label: 'narrow sheet',
      });
      await page.setViewportSize({ width: 780, height: 800 });
      await expect
        .poll(async () => (await host(page).locator('canvas').boundingBox())?.width)
        .toBeGreaterThan(old.width);
      await expect(host(page)).toHaveAttribute('data-started', '1');
    });
  });
});
