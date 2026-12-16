/** Exercise generated adapters through real renderers, resolving only the installed tarball. */
import assert from 'node:assert/strict';
import { cp, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, firefox, webkit, expect } from '@playwright/test';

export async function verifyFrameworkConsumers(consumerDir) {
  const fixtureDir = join(consumerDir, 'fixtures');
  const outputDir = join(consumerDir, 'browser');
  await cp(
    fileURLToPath(new URL('../tests/fixtures/framework-consumers', import.meta.url)),
    fixtureDir,
    { recursive: true }
  );
  await mkdir(outputDir);
  const frameworks = ['angular', 'react', 'vue'];
  for (const framework of frameworks) {
    await build({
      entryPoints: [join(fixtureDir, `${framework}.mjs`)],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      outfile: join(outputDir, `${framework}.js`),
      define: {
        'process.env.NODE_ENV': '"development"',
        __VUE_OPTIONS_API__: 'true',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      },
    });
  }
  // A fixed route allowlist avoids exposing temporary install contents to the browser.
  const assets = new Map(
    await Promise.all(
      frameworks.flatMap(name =>
        ['js', 'css'].map(async extension => [
          `/${name}.${extension}`,
          await readFile(join(outputDir, `${name}.${extension}`)),
        ])
      )
    )
  );
  for (const file of ['pdf', 'pdf.worker']) {
    const url = new URL(import.meta.resolve('pdfjs-dist/legacy/build/' + file + '.min.mjs'));
    assets.set('/' + file + '.mjs', await readFile(url));
  }
  assets.set(
    '/manifest.pdf',
    await readFile(new URL('../.storybook/static/manifest.pdf', import.meta.url))
  );
  const server = createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/scan.svg') {
      response.setHeader('Content-Type', 'image/svg+xml');
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"/>');
    } else if (assets.has(pathname)) {
      response.setHeader(
        'Content-Type',
        pathname.endsWith('.pdf')
          ? 'application/pdf'
          : pathname.endsWith('.css')
            ? 'text/css'
            : 'text/javascript'
      );
      response.end(assets.get(pathname));
    } else if (frameworks.includes(pathname.slice(1))) {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        `<!doctype html><html lang="en"><meta charset="utf-8"><title>Packaged consumer</title><link rel="stylesheet" href="${pathname}.css"><body><consumer-root></consumer-root><script type="module" src="${pathname}.js"></script></body></html>`
      );
    } else {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const engines = { chromium, firefox, webkit };
  try {
    for (const name of (process.env.FRAMEWORK_BROWSERS ?? 'chromium').split(',')) {
      assert.ok(engines[name], `Unknown framework browser: ${name}`);
      const browser = await engines[name].launch();
      try {
        for (const framework of frameworks) {
          const page = await browser.newPage();
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          try {
            await page.goto(`http://127.0.0.1:${server.address().port}/${framework}`);
            await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
            if (framework === 'angular') await verifyAngular(page);
            else await verifyReactiveRenderer(page, framework);
            await verifyShellIdentity(page);
            const viewer = page
              .locator('ds-image-pan-zoom')
              .filter({ has: page.getByRole('img', { name: 'Packing slip' }) });
            await expect(viewer.getByRole('img', { name: 'Packing slip' })).toBeVisible();
            await viewer.getByRole('button', { name: 'Zoom in' }).click();
            await expect.poll(() => page.evaluate(() => window.consumer.zoom)).toBe(1.5);
            await verifyUpload(page);
            await verifyReorder(page);
            await verifyDocuments(page);
            await verifyGallery(page);
            await verifyCarousel(page);
            await verifyMonthPicker(page);
            assert.deepEqual(errors, [], `${framework} browser errors`);
            console.log(`✅ Packed ${framework} consumer (${name})`);
          } catch (error) {
            const markup = await page
              .locator('consumer-root')
              .innerHTML()
              .catch(() => 'unavailable');
            throw new Error(`${framework}/${name}: ${errors.join('\n')}\n${markup.slice(-8000)}`, {
              cause: error,
            });
          } finally {
            await page.close();
          }
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise((resolve, reject) =>
      server.close(error => (error ? reject(error) : resolve()))
    );
  }
}

async function verifyMonthPicker(page) {
  const picker = page.locator('ds-month-picker');
  await expect(picker.getByRole('gridcell', { name: 'January 2026' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await picker.getByRole('gridcell', { name: 'May 2026' }).click();
  await expect(page.locator('#period')).toHaveText('2026-05');
  await picker.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#period')).toHaveText('');
}

async function verifyCarousel(page) {
  const carousel = page.locator('ds-carousel');
  const note = carousel.getByRole('textbox', { name: 'Dock note' });
  await note.fill('Retained');
  await carousel.getByRole('button', { name: 'Next item' }).click();
  await expect.poll(() => page.evaluate(() => window.consumer.currentSlide)).toBe('seal');
  await carousel.getByRole('textbox', { name: 'Seal note' }).fill('Confirmed');
  await carousel.getByRole('button', { name: 'Previous item' }).click();
  await expect.poll(() => page.evaluate(() => window.consumer.currentSlide)).toBe('dock');
  await expect(note).toHaveValue('Retained');
}

async function verifyGallery(page) {
  const gallery = page.locator('ds-gallery');
  await page.getByRole('button', { name: 'Inspect delivery' }).click();
  await expect(gallery.getByRole('img', { name: 'Dock 14' })).toBeVisible();
  await gallery.getByRole('button', { name: 'Next image' }).click();
  await expect(gallery.getByRole('img', { name: 'Seal 026491' })).toBeVisible();
  await gallery.getByRole('button', { name: 'Close gallery' }).press('Escape');
  await expect(gallery.getByRole('dialog')).toHaveCount(0);
  await expect(gallery.locator('img')).toHaveCount(0);
}

async function verifyDocuments(page) {
  const viewer = page.locator('ds-document-viewer');
  const image = viewer.getByRole('img', { name: 'Dispatch receipt' });
  await expect(image).toBeVisible();
  await viewer.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Manifest.pdf' }).click();
  await expect(viewer.getByText('Freight manifest', { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(viewer.locator('canvas')).toBeVisible();
  await viewer.getByRole('button', { name: 'Next page' }).click();
  await expect(viewer.getByText('Delivery instructions', { exact: true })).toBeVisible();
  await viewer.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Scan.svg' }).click();
  await expect(image).toBeVisible();
  await expect(viewer.locator('canvas')).toHaveCount(0);
}

async function verifyReorder(page) {
  const host = page.locator('ds-reorderable-list');
  const editor = host.getByRole('textbox', { name: 'Stop note' });
  await editor.fill('Call before arrival');
  const original = await editor.elementHandle();
  const handle = host.getByRole('button', { name: 'Reorder Pickup' });
  await handle.press('Alt+ArrowDown');
  await expect(host.getByRole('listitem').last().locator('button')).toHaveAccessibleName(
    'Reorder Pickup'
  );
  await expect(handle).toBeFocused();
  assert.ok(await editor.evaluate((current, before) => current === before, original));
  await expect(editor).toHaveValue('Call before arrival');
  await handle.press('Alt+ArrowUp');
  await expect(host.getByRole('listitem').first().locator('button')).toHaveAccessibleName(
    'Reorder Pickup'
  );
}

async function verifyUpload(page) {
  const upload = page.locator('ds-file-upload');
  await upload.locator('input[type=file]').setInputFiles([
    { name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('receipt') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') },
  ]);
  await expect(upload).toContainText('notes.txt');
  await expect(upload.getByRole('progressbar')).toHaveAttribute('value', '35');
  await page.evaluate(() => window.consumer.upload.update('1', 'failed'));
  const button = action => upload.getByRole('button', { name: action + ' receipt.pdf' });
  await button('Retry').click();
  await expect(upload.getByRole('progressbar')).toHaveAttribute('value', '35');
  await expect(upload.getByRole('button', { name: /receipt\.pdf/ })).toHaveCount(1);
  await button('Remove').click();
  await expect(upload.getByRole('progressbar')).toHaveCount(0);
  await page.evaluate(() => window.consumer.upload.update('1', 'complete'));
  await expect(upload.getByRole('button', { name: /receipt\.pdf/ })).toHaveCount(0);
  await upload.getByRole('group').evaluate(el => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['scan'], 'scan.pdf'));
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  });
  await expect(upload.getByRole('progressbar', { name: 'Uploading scan.pdf' })).toBeVisible();
  await page.evaluate(() => window.consumer.upload.update('2', 'complete'));
  await expect(upload.getByText('Uploaded', { exact: true })).toBeVisible();
}

async function verifyShellIdentity(page) {
  await page.evaluate(() => {
    window.retainedInput = document.querySelector('#text');
  });
  for (const [width, mode] of [
    [375, 'mobile'],
    [900, 'tablet'],
    [1280, 'desktop'],
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('#shell')).toHaveAttribute('responsive-mode', mode);
    assert.equal(
      await page.evaluate(() => window.retainedInput === document.querySelector('#text')),
      true
    );
    await expect(page.locator('#text input')).toHaveValue('cycle-1');
  }
}

async function verifyAngular(page) {
  const input = id => page.locator(`#${id} input`);
  const snapshot = () => page.evaluate(() => window.consumer.snapshot());
  await expect(input('text')).toHaveValue('initial');
  await input('text').fill('edited');
  await page.locator('#after').focus();
  assert.deepEqual((await snapshot()).text, {
    value: 'edited',
    dirty: true,
    touched: true,
    disabled: false,
    valid: true,
  });
  await input('text').fill('');
  assert.equal((await snapshot()).text.valid, false);
  await input('numeric').fill('7.25');
  assert.equal((await snapshot()).numeric.value, 7.25);
  await input('numeric').fill('');
  assert.equal((await snapshot()).numeric.value, null);
  await input('blur').fill('blurred');
  assert.equal((await snapshot()).blur.value, 'initial');
  await page.locator('#after').focus();
  assert.equal((await snapshot()).blur.value, 'blurred');
  await input('submit').fill('submitted');
  await page.locator('#after').focus();
  assert.equal((await snapshot()).submit.value, 'initial');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  assert.equal((await snapshot()).submit.value, 'submitted');
  await page.evaluate(() => window.consumer.form.controls.text.disable());
  await expect(input('text')).toBeDisabled();
  await page.evaluate(() => {
    const { form } = window.consumer;
    form.controls.text.enable();
    form.reset({
      text: 'reset',
      numeric: null,
      range: [0, 100],
      selection: 'two',
      blur: null,
      submit: null,
    });
    window.consumer.options.set([{ value: 'two', label: 'Second option' }]);
  });
  await expect(input('text')).toHaveValue('reset');
  await expect(input('numeric')).toHaveValue('');
  await expect(page.locator('#range')).toHaveJSProperty('value', [0, 100]);
  await page.locator('#range').getByRole('slider').first().focus();
  await page.keyboard.press('ArrowRight');
  assert.deepEqual((await snapshot()).range.value, [1, 100]);
  await expect(page.locator('#selection')).toContainText('Second option');
  const afterReset = await snapshot();
  assert.equal(afterReset.text.dirty, false);
  assert.equal(afterReset.text.touched, false);
  assert.equal(
    await page.evaluate(() => new FormData(document.querySelector('#owner')).get('external')),
    'external value'
  );
  // Angular destroys and recreates the generated adapter while the form model survives.
  for (let pass = 0; pass < 2; pass += 1) {
    await page.evaluate(() => window.consumer.mounted.set(false));
    await expect(page.locator('#text')).toHaveCount(0);
    await page.evaluate(() => {
      window.consumer.form.controls.text.setValue('reinserted');
      window.consumer.mounted.set(true);
    });
    await expect(input('text')).toHaveValue('reinserted');
    await input('text').fill(`cycle-${pass}`);
    assert.equal((await snapshot()).text.value, `cycle-${pass}`);
  }
}

async function verifyReactiveRenderer(page, framework) {
  const input = page.locator('#text input');
  await expect(input).toHaveValue('initial');
  await expect(page.getByRole('button', { name: 'Open review' })).toBeVisible();
  assert.deepEqual(
    await page
      .locator('[aria-label], [aria-labelledby], [aria-describedby]')
      .evaluateAll(elements =>
        elements.flatMap(element =>
          Array.from(element.attributes)
            .filter(
              attribute => attribute.name.startsWith('aria-') && attribute.value.includes('Symbol(')
            )
            .map(attribute => attribute.name)
        )
      ),
    [],
    'Omitted ARIA props must not become serialized framework sentinels'
  );
  await input.fill('edited');
  await expect(page.locator('#value')).toHaveText('edited');
  assert.deepEqual(await page.evaluate(() => window.consumer.events), ['edited']);
  await page.evaluate(() => window.consumer.setValue('controlled'));
  await expect(input).toHaveValue('controlled');
  assert.deepEqual(await page.evaluate(() => window.consumer.events), ['edited']);
  if (framework === 'react') {
    assert.equal(
      await page.evaluate(
        () => window.consumer.inputRef.current === document.querySelector('#text')
      ),
      true
    );
  } else {
    await page.getByRole('switch').click();
    await expect(page.locator('#checked')).toHaveText('true');
  }
  for (let pass = 0; pass < 2; pass += 1) {
    await page.evaluate(() => {
      window.detachedInput = document.querySelector('#text');
      window.consumer.setMounted(false);
    });
    await expect(page.locator('#text')).toHaveCount(0);
    const eventCount = await page.evaluate(() => window.consumer.events.length);
    await page.evaluate(() =>
      window.detachedInput.dispatchEvent(
        new CustomEvent('dsChange', { detail: 'stale', bubbles: true })
      )
    );
    assert.equal(
      await page.evaluate(() => window.consumer.events.length),
      eventCount,
      'Removed wrapper retained a listener'
    );
    await page.evaluate(() => window.consumer.setMounted(true));
    await expect(input).toHaveValue(pass === 0 ? 'controlled' : 'cycle-0');
    await input.fill(`cycle-${pass}`);
    assert.equal(await page.evaluate(() => window.consumer.events.length), eventCount + 1);
  }
  await page.getByRole('button', { name: 'Open review' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Review' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Review' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open review' })).toBeFocused();
}
