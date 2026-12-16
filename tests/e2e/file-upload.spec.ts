import { expect, test, type Locator } from '@playwright/test';
import { expectDefiniteBounds, expectGeometryClose } from './rendered-geometry';
import type { FileUploadItem } from '../../src/wc/components/FileUpload/file-upload-model';

const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('hello') });
const scan: FileUploadItem = {
  id: 'scan',
  name: 'scan.pdf',
  size: 48,
  status: 'complete',
  previewable: true,
};
const setItems = (upload: Locator, items: FileUploadItem[]) =>
  upload.evaluate((el, items) => {
    (el as HTMLDsFileUploadElement).items = items;
  }, items);

async function drop(upload: Locator, names: string[]) {
  return upload.getByRole('group').evaluate((el, names) => {
    const dataTransfer = new DataTransfer();
    for (const name of names) dataTransfer.items.add(new File(['hello'], name));
    const dispatch = (type: string) =>
      el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
    dispatch('dragover');
    return dispatch('drop');
  }, names);
}

test.describe('FileUpload @cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/file-upload.html');
    await expect(page.locator('input[type=file]')).toBeAttached();
  });

  test('picker, repeat selections and drops share capacity and validation without sending files', async ({
    page,
  }) => {
    const upload = page.locator('ds-file-upload');
    const picker = upload.locator('input');
    const requests: string[] = [];
    page.on('request', r => {
      if (r.method() !== 'GET') requests.push(r.url());
    });
    await picker.focus();
    const chooser = page.waitForEvent('filechooser');
    await picker.press('Enter');
    await (
      await chooser
    ).setFiles([
      pdf('first.pdf'),
      { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('bad') },
      { ...pdf('large.pdf'), buffer: Buffer.from('123456') },
    ]);
    await expect(upload).toHaveAttribute('data-rejected', 'type,size');
    await expect(upload.getByRole('status').first()).toContainText('bad.txt');
    await expect(upload.getByRole('progressbar')).toHaveAttribute('value', '15');
    await expect(picker).toHaveValue('');
    await picker.setInputFiles(pdf('first.pdf'));
    await expect(upload).toHaveAttribute('data-rejected', 'duplicate');
    expect(await drop(upload, ['first.pdf', 'unknown', 'two.PDF', 'three.pdf', 'four.pdf'])).toBe(
      false
    );
    await expect(upload).toHaveAttribute('data-rejected', 'duplicate,type,count');
    await expect(upload.getByRole('progressbar')).toHaveCount(3);
    await upload.getByRole('button', { name: 'Remove first.pdf' }).click();
    await picker.setInputFiles(pdf('first.pdf'));
    await expect(upload).toHaveAttribute('data-rejected', '');
    await expect(upload.getByRole('progressbar')).toHaveCount(3);
    expect(requests).toEqual([]);
  });

  test('queued and uploading files each offer only the remove cross', async ({ page }) => {
    const upload = page.locator('ds-file-upload');
    await setItems(upload, [
      { ...scan, id: 'q', name: 'queued.pdf', status: 'queued' },
      { ...scan, id: 'u', name: 'active.pdf', status: 'uploading' },
    ]);
    const rows = upload.getByRole('listitem');
    await expect(rows.getByRole('button')).toHaveCount(2);
    for (const name of ['queued.pdf', 'active.pdf']) {
      const row = rows.filter({ hasText: name });
      await expect(row.getByRole('button')).toHaveAccessibleName('Remove ' + name);
      await expect(row.locator('ds-button-unfilled')).toHaveJSProperty('icon', 'Cross');
    }
    await rows.getByRole('button', { name: 'Remove queued.pdf' }).press('Space');
    await expect(upload).toHaveAttribute('data-last', 'remove-q');
    await expect(rows.getByRole('button', { name: 'Remove active.pdf' })).toBeFocused();
  });

  test('keyboard actions use stable IDs and preserve focus when rows disappear', async ({
    page,
  }) => {
    const upload = page.locator('ds-file-upload');
    const picker = upload.locator('input');
    await setItems(upload, [
      { ...scan, id: '1', name: 'one.pdf' },
      { ...scan, id: '2', name: 'two.pdf', status: 'failed' },
    ]);
    const action = (name: string) => upload.getByRole('button', { name });
    await action('Preview one.pdf').press('Enter');
    await expect(upload).toHaveAttribute('data-last', 'preview-1');
    await action('Retry two.pdf').press('Space');
    await expect(upload).toHaveAttribute('data-last', 'retry-2');
    await expect(action('Remove two.pdf')).toBeFocused();
    await action('Remove one.pdf').press('Enter');
    await expect(action('Remove two.pdf')).toBeFocused();
    await action('Remove two.pdf').press('Enter');
    await expect(picker).toBeFocused();
    await expect(upload.getByRole('status').last()).toContainText('two.pdf removed');
  });

  test('the latest snapshot wins across reordered updates, removal and reconnection', async ({
    page,
  }) => {
    const upload = page.locator('ds-file-upload');
    const live = upload.getByRole('status').last();
    const file: FileUploadItem = {
      id: 'b',
      name: 'proof.png',
      size: 9,
      status: 'uploading',
      progress: 10,
    };
    await setItems(upload, [scan, file]);
    await expect(live).toContainText('proof.png');
    const before = await live.textContent();
    await setItems(upload, [{ ...file, progress: 140 }, scan]);
    await expect(upload.getByRole('progressbar')).toHaveAttribute('value', '100');
    expect(await live.textContent()).toBe(before);
    await setItems(upload, [{ ...file, status: 'failed', error: 'Reconnect to retry.' }, scan]);
    await expect(live).toContainText('Reconnect to retry.');
    await upload.getByRole('button', { name: 'Retry proof.png' }).click();
    await expect(upload).toHaveAttribute('data-last', 'retry-b');
    await setItems(upload, [scan]);
    await expect(upload.getByRole('progressbar')).toHaveCount(0);
    await upload.evaluate(el => {
      const parent = el.parentElement!;
      el.remove();
      (el as HTMLDsFileUploadElement).items = [];
      parent.append(el);
    });
    await expect(upload.getByRole('listitem')).toHaveCount(0);
    await drop(upload, ['new.pdf']);
    await expect(upload.getByRole('progressbar')).toHaveCount(1);
  });

  test('read-only permits preview only, disabled prevents all intent', async ({ page }) => {
    const upload = page.locator('ds-file-upload');
    await setItems(upload, [scan]);
    await upload.evaluate(el => {
      (el as HTMLDsFileUploadElement).readOnly = true;
    });
    await expect(upload.locator('input')).toHaveCount(0);
    await expect(upload.getByRole('button')).toHaveCount(1);
    await upload.getByRole('button', { name: 'Preview scan.pdf' }).click();
    await expect(upload).toHaveAttribute('data-last', 'preview-scan');
    await drop(upload, ['new.pdf']);
    await upload.evaluate(el => {
      Object.assign(el, { readOnly: false, disabled: true });
    });
    await expect(upload.locator('input')).toBeDisabled();
    await expect(upload.getByRole('button', { name: 'Preview scan.pdf' })).toBeDisabled();
    await expect(upload.getByRole('button', { name: 'Remove scan.pdf' })).toBeDisabled();
    await drop(upload, ['other.pdf']);
    await expect(upload.getByRole('listitem')).toHaveCount(1);
    await expect(upload).not.toHaveAttribute('data-rejected', /.*/);
  });

  test('a broken thumbnail falls back and late errors cannot hide its replacement', async ({
    page,
  }) => {
    const upload = page.locator('ds-file-upload');
    await page.route('**/bad.png', route =>
      route.fulfill({ contentType: 'image/png', body: 'corrupt' })
    );
    await page.route('**/good.svg', route =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="48"/>',
      })
    );
    await setItems(upload, [{ ...scan, thumbnailUrl: '/bad.png' }]);
    const img = upload.locator('img');
    await expect(img).toHaveAttribute('hidden', '');
    const stale = await img.elementHandle();
    await setItems(upload, [{ ...scan, thumbnailUrl: '/good.svg' }]);
    await expect(img).toHaveAttribute('src', /good.svg/);
    await stale!.evaluate(el => el.dispatchEvent(new Event('error')));
    await expect(img).toBeVisible();
    const bounds = await expectDefiniteBounds(img, { label: 'image' });
    const frame = await expectDefiniteBounds(img.locator('..'), { label: 'thumbnail frame' });
    expectGeometryClose(bounds.height, frame.height, 'thumbnail uses the full frame');
    await setItems(upload, [{ ...scan, thumbnailUrl: 'javascript:void(0)' }]);
    await expect(img).toHaveCount(0);
  });

  test.describe('narrow touch layouts', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 720 }, reducedMotion: 'reduce' });
    test('wraps long names and supports tap actions in both themes and presentations', async ({
      page,
    }) => {
      const upload = page.locator('ds-file-upload');
      const name = 'delivery-'.repeat(12) + 'photo.png';
      for (const layout of ['list', 'tiles'] as const) {
        await upload.evaluate((el, layout) => {
          document.documentElement.dataset.theme = layout === 'tiles' ? 'dark' : 'light';
          (el as HTMLDsFileUploadElement).layout = layout;
        }, layout);
        await setItems(upload, [{ ...scan, name, status: 'uploading' }]);
        const button = upload.getByRole('listitem').getByRole('button');
        await expect(button).toHaveAccessibleName('Remove ' + name);
        await expect(upload.locator('ds-loader')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        await button.tap();
        await expect(upload).toHaveAttribute('data-last', 'remove-scan');
        await expect(upload.getByRole('listitem')).toHaveCount(0);
      }
    });
  });

  test('keeps focus, borders and state text in forced colors', async ({ page, browserName }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    test.skip(
      !(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)),
      browserName + ' does not emulate forced colors'
    );
    const upload = page.locator('ds-file-upload');
    await setItems(upload, [{ ...scan, status: 'failed', error: 'Try again.' }]);
    await upload.locator('input').focus();
    await expect(upload.locator('input').locator('..')).toHaveCSS('outline-style', 'solid');
    await expect(upload.getByRole('listitem')).toHaveCSS('border-top-style', 'solid');
    await expect(upload.getByText('Upload failed. Try again.', { exact: true })).toBeVisible();
  });
});
