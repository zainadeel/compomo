import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('Media review stories @cross-browser', () => {
  test('only completed transfers open the requested image or PDF and release their resources', async ({
    page,
  }) => {
    const workers: string[] = [];
    page.on('worker', worker => workers.push(worker.url()));
    await page.goto('/media-review.html');
    const upload = page.locator('ds-file-upload');
    const picker = upload.locator('input[type=file]');
    const advance = button(page, 'Advance transfers');
    const image = { mimeType: 'image/png', buffer: await advance.screenshot() };
    const pdf = {
      mimeType: 'application/pdf',
      buffer: readFileSync('.storybook/static/manifest.pdf'),
    };
    await picker.setInputFiles([
      { name: 'dock.png', ...image },
      { name: 'removed.png', ...image },
      { name: 'seal.png', ...image },
      { name: 'original.pdf', ...pdf },
      { name: 'manifest.pdf', ...pdf },
    ]);
    const previews = upload.getByRole('button', { name: /^Preview / });
    await expect(upload.getByText('Queued', { exact: true })).toHaveCount(5);
    await expect(previews).toHaveCount(0);
    await advance.click();
    await expect(upload.getByRole('progressbar')).toHaveCount(5);
    await expect(previews).toHaveCount(0);
    const urls = await upload.locator('img').evaluateAll(images => images.map(img => img.src));
    await button(page, 'Remove removed.png').click();
    await advance.click();
    await expect(previews).toHaveCount(4);
    await expect(upload.getByText('removed.png')).toHaveCount(0);

    const previewImage = button(page, 'Preview seal.png');
    await previewImage.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    await expect(dialog.getByRole('img', { name: 'seal.png' })).toBeVisible();
    await button(page, 'Zoom in').click();
    await expect(dialog).toContainText('150%');
    await button(page, 'Previous image').click();
    await expect(dialog.getByRole('img', { name: 'dock.png' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(previewImage).toBeFocused();
    expect(workers).toHaveLength(0);

    const previewPDF = button(page, 'Preview manifest.pdf');
    await previewPDF.press('Enter');
    await expect(dialog.getByRole('combobox')).toContainText('manifest.pdf');
    await expect(dialog.getByText('Freight manifest', { exact: true })).toBeVisible({
      timeout: 12000,
    });
    expect(workers).toHaveLength(1);
    await button(page, 'Next page').click();
    await expect(dialog.getByText('Delivery instructions', { exact: true })).toBeVisible();
    await button(page, 'Done').click();
    await expect(previewPDF).toBeFocused();
    await expect(page.locator('ds-document-viewer canvas')).toHaveCount(0);

    const available = () =>
      page.evaluate(
        list =>
          Promise.all(
            list.map(url =>
              fetch(url).then(
                response => response.ok,
                () => false
              )
            )
          ),
        urls
      );
    expect(await available()).toEqual([true, false, true]);
    await page.evaluate(() => (window as Window & { unmount(): void }).unmount());
    expect(await available()).toEqual([false, false, false]);
  });

  test.describe('Carousel to Gallery', () => {
    test.use({ hasTouch: true, viewport: { width: 375, height: 800 }, reducedMotion: 'reduce' });
    for (const action of ['click', 'tap'] as const) {
      test(`returns focus to the exact thumbnail after a ${action}`, async ({ page }) => {
        await page.goto('/media-review.html?carousel');
        const next = button(page, 'Next item');
        await next[action]();
        await expect(next).toBeDisabled();
        const trigger = button(page, 'Expand Seal tag');
        await trigger[action]();
        await expect(
          page.getByRole('dialog').getByRole('img', { name: /Security seal/ })
        ).toBeVisible();
        const close = button(page, 'Close gallery');
        await expect(close).toBeFocused();
        if (action === 'tap') await close.tap();
        else await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
      });
    }
  });
});
