import { expect, test, type Page } from '@playwright/test';
import type { CarouselChange } from '../../src/wc/components/Carousel/carousel-model';

const host = (page: Page) => page.locator('ds-carousel');
const track = (page: Page) => host(page).getByRole('group', { name: 'Slides', exact: true });
const next = (page: Page) => host(page).getByRole('button', { name: 'Next item' });
const previous = (page: Page) => host(page).getByRole('button', { name: 'Previous item' });
const position = async (page: Page) =>
  JSON.parse((await host(page).getAttribute('data-position')) || '{}') as CarouselChange;
async function open(page: Page, options = '') {
  await page.goto('/carousel.html?' + options);
  await expect(host(page)).toHaveAttribute('data-position', /visibleIds/);
}

test.describe('Carousel @cross-browser', () => {
  test('measures mixed widths, partial edges, manual scrolling and resize in both directions', async ({
    page,
  }) => {
    await open(page);
    await expect(host(page).getByRole('region', { name: 'Deliveries' })).toBeVisible();
    await expect(previous(page)).toBeDisabled();
    expect(await position(page)).toMatchObject({
      activeId: 'a',
      visibleIds: ['a', 'b', 'c'],
      canNext: true,
    });
    await expect(host(page).getByRole('status')).toHaveText('1–2 of 5');
    await next(page).click();
    await expect
      .poll(() => position(page))
      .toMatchObject({ activeId: 'b', source: 'next', canPrevious: true });
    const x = (await track(page).boundingBox())!.x;
    expect(Math.abs((await page.locator('[slot=b]').boundingBox())!.x - x)).toBeLessThanOrEqual(1);
    await track(page).evaluate(el => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
    await expect
      .poll(() => position(page))
      .toMatchObject({ visibleIds: ['c', 'd', 'e'], source: 'scroll', canNext: false });
    await expect(next(page)).toBeDisabled();
    await expect(host(page).getByRole('status')).toHaveText('4–5 of 5');
    await page.locator('main').evaluate(el => (el.style.width = '60rem'));
    await expect(next(page)).toHaveCount(0);
    expect((await position(page)).visibleIds).toHaveLength(5);
    await page.locator('main').evaluate(el => (el.style.width = '14rem'));
    await expect(next(page)).toBeEnabled();
    await expect(previous(page)).toBeEnabled();
    expect((await position(page)).activeId).toBe('d');
  });

  test('keeps keyboard focus in view and preserves editors across navigation and reordering', async ({
    page,
  }) => {
    await open(page, 'single&items=abc');
    const note = page.getByRole('textbox', { name: 'Note a' });
    await track(page).focus();
    await page.keyboard.press('Tab');
    await expect(note).toBeFocused();
    await note.fill('Keep me');
    const original = await note.elementHandle();
    await note.press('ArrowLeft');
    await expect(note).toBeFocused();
    await expect(host(page).locator('[inert]')).toHaveCount(2);
    await page.locator('[slot=b]').focus();
    await expect(note).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(next(page)).toBeFocused();
    await next(page).press('Enter');
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'b', visibleIds: ['b'] });
    await next(page).press('Enter');
    await expect(next(page)).toBeDisabled();
    await expect(track(page)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'b', source: 'previous' });
    await host(page).evaluate((el: HTMLDsCarouselElement) => {
      el.items = [...el.items].reverse();
    });
    await expect(host(page).locator('[data-id=c]')).toHaveAccessibleName('Stop c, 1 of 3');
    await previous(page).click();
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'c', canPrevious: false });
    await host(page).evaluate((el: HTMLDsCarouselElement) => {
      el.activeId = 'a';
    });
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'a' });
    await expect(note).toHaveValue('Keep me');
    expect(await note.evaluate((el, initial) => el === initial, original)).toBe(true);
    await note.focus();
    await host(page).evaluate((el: HTMLDsCarouselElement) => {
      el.activeId = 'c';
    });
    await expect(track(page)).toBeFocused();
  });

  test('reveals external IDs at shared end stops and handles insertion, removal and reconnection', async ({
    page,
  }) => {
    await open(page, 'active=e');
    await expect(next(page)).toBeDisabled();
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'e', source: 'external' });
    await host(page).evaluate((el: HTMLDsCarouselElement) => {
      el.activeId = 'f';
    });
    await host(page).evaluate((el: HTMLDsCarouselElement) => {
      const input = document.createElement('input');
      input.slot = 'f';
      input.setAttribute('aria-label', 'Note f');
      el.append(input);
      el.items = [...el.items, { id: 'f', label: 'Stop f' }];
    });
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'f', canNext: false });
    await expect(page.getByRole('textbox', { name: 'Note f' })).toBeInViewport({ ratio: 0.99 });
    await host(page).evaluate((el: HTMLDsCarouselElement) => {
      el.items = el.items.slice(0, -1);
    });
    await expect(previous(page)).toBeDisabled();
    await host(page).evaluate(async (el: HTMLDsCarouselElement) => {
      const parent = el.parentElement!;
      el.remove();
      el.activeId = 'c';
      el.presentation = 'single';
      await new Promise(requestAnimationFrame);
      parent.append(el);
    });
    await expect.poll(() => position(page)).toMatchObject({ visibleIds: ['c'] });
    await next(page).click();
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'd', source: 'next' });
  });

  test('rapid navigation accumulates steps and stops when detached', async ({ page }) => {
    await open(page, 'single');
    await next(page).evaluate(el => {
      el.click();
      el.click();
    });
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'c', source: 'next' });
    const result = await host(page).evaluate(async (el: HTMLDsCarouselElement) => {
      const parent = el.parentElement!;
      const changes: string[] = [];
      el.addEventListener('dsCarouselChange', e => changes.push(e.detail.source));
      el.shadowRoot!.querySelector<HTMLButtonElement>('.next button')!.click();
      el.remove();
      await new Promise(r => setTimeout(r, 250));
      parent.append(el);
      return changes;
    });
    expect(result).toEqual([]);
    await expect(previous(page)).toBeEnabled();
    await previous(page).click();
    await expect.poll(() => position(page)).toMatchObject({ activeId: 'b', source: 'previous' });
  });

  test('handles empty and single collections without redundant controls', async ({ page }) => {
    await open(page, 'items=');
    await expect(host(page)).toContainText('No items to display.');
    await expect(host(page).getByRole('button')).toHaveCount(0);
    await open(page, 'items=a');
    await expect(host(page).getByRole('button')).toHaveCount(0);
    await expect(track(page)).toHaveAttribute('tabindex', '-1');
    await expect(page.getByRole('textbox')).toBeVisible();
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
    test('native swipe scrolls without activating the thumbnail @chromium-only', async ({
      page,
    }) => {
      await open(page, 'media&single&items=ab');
      await expect(next(page)).toBeEnabled();
      const session = await page.context().newCDPSession(page);
      for (const x of [280, 240, 180, 120, 60, 30]) {
        await session.send('Input.dispatchTouchEvent', {
          type: x === 280 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x, y: 50 }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect
        .poll(() => position(page))
        .toMatchObject({ activeId: 'b', source: 'scroll', canNext: false });
      await expect(host(page)).not.toHaveAttribute('data-expand', /.+/);
    });

    test('keeps compact navigation accessible and requests expansion without loading viewers', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });

      await open(page, 'media&compact&single');
      await expect(track(page)).toHaveCSS('scroll-behavior', 'auto');
      await expect(track(page)).toHaveCSS('overscroll-behavior-y', 'auto');
      await next(page).tap();
      expect(await track(page).evaluate(el => el.scrollLeft >= el.clientWidth)).toBe(true);
      await expect(host(page).getByRole('status')).toHaveText('2 of 5');
      await host(page).getByRole('button', { name: 'Expand Stop b' }).tap();
      await expect(host(page)).toHaveAttribute('data-expand', 'b');
      expect(
        await page.evaluate(() =>
          ['ds-gallery', 'ds-document-viewer', 'ds-file-upload'].some(
            tag => !!customElements.get(tag)
          )
        )
      ).toBe(false);
    });
  });
});
