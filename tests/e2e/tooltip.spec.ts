import { expect, test, type Locator } from '@playwright/test';

async function waitForPopupPosition(popup: Locator) {
  await expect(popup).toHaveAttribute('data-side', /^(top|right|bottom|left)$/);
  await popup.evaluate(
    () =>
      new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/tooltip.html');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
});

test('links aria-describedby only while the popup exists and preserves consumer ids @pr-critical', async ({
  page,
}) => {
  const anchor = page.locator('#aria-anchor');
  await expect(anchor).toHaveAttribute('aria-describedby', 'existing-description');

  await page.keyboard.press('Tab');
  await expect(anchor).toBeFocused();
  const popup = page.getByRole('tooltip', { name: 'Supplementary label' });
  await expect(popup).toBeVisible();
  await expect(popup).toHaveCSS('border-radius', '2px');
  const popupId = await popup.getAttribute('id');
  await expect(anchor).toHaveAttribute('aria-describedby', `existing-description ${popupId}`);

  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(anchor).toHaveAttribute('aria-describedby', 'existing-description');
  await expect(anchor).toBeFocused();
});

test('preserves explicit line breaks as a compact unbulleted list', async ({ page }) => {
  const anchor = page.locator('#multiline-anchor');
  await anchor.hover();
  const popup = page.getByRole('tooltip', { name: /Main operations\s+West Coast/ });
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute('data-side', 'bottom');
  await expect(popup.locator('ds-text')).toHaveText('Main operations\nWest Coast');
  await expect(popup.locator('ds-text')).toHaveCSS('white-space', 'pre-line');
});

test('tracks its trigger through nested scrolling and viewport resize @pr-critical', async ({
  page,
}) => {
  const scroller = page.locator('#scroll-container');
  await scroller.evaluate(element => {
    element.scrollTop = 300;
  });
  const scrollAnchor = page.locator('#scroll-anchor');
  await scroller.focus();
  await page.keyboard.press('Tab');
  await expect(scrollAnchor).toBeFocused();
  const popup = page.getByRole('tooltip', { name: 'Scrolling label' });
  await expect(popup).toBeVisible();
  await waitForPopupPosition(popup);

  const before = await popup.boundingBox();
  await scroller.evaluate(element => {
    element.scrollTop += 40;
  });
  await expect
    .poll(async () => (await popup.boundingBox())?.y)
    .toBeCloseTo((before?.y ?? 0) - 40, 0);

  await page.keyboard.press('Escape');
  const resizeAnchor = page.locator('#resize-anchor');
  await page.keyboard.press('Tab');
  await expect(resizeAnchor).toBeFocused();
  const resizePopup = page.getByRole('tooltip', { name: 'Resize label' });
  await expect(resizePopup).toBeVisible();
  await waitForPopupPosition(resizePopup);
  const wide = await resizePopup.boundingBox();
  await page.setViewportSize({ width: 640, height: 600 });
  await expect
    .poll(async () => (await resizePopup.boundingBox())?.x)
    .toBeLessThan(wide?.x ?? Infinity);
});

test('flips to the opposite side before clamping', async ({ page }) => {
  await page.locator('#top-edge-anchor').hover();
  const topPopup = page.getByRole('tooltip', { name: 'Top collision' });
  await expect(topPopup).toHaveAttribute('data-side', 'bottom');

  await page.locator('#right-edge-anchor').hover();
  const rightPopup = page.getByRole('tooltip', { name: 'Right collision' });
  await expect(rightPopup).toHaveAttribute('data-side', 'left');
});

test('rebinds when the slotted trigger is replaced', async ({ page }) => {
  await page.locator('#swap-trigger').click();
  const replacement = page.locator('#dynamic-anchor-b');
  await expect(replacement).toBeVisible();
  await replacement.hover();
  const popup = page.getByRole('tooltip', { name: 'Dynamic label' });
  await expect(popup).toBeVisible();

  const anchorBox = await replacement.boundingBox();
  const popupBox = await popup.boundingBox();
  expect(popupBox?.x).toBeGreaterThan(anchorBox?.right ?? 0);
});

test('rebinds after the tooltip host is disconnected and reinserted', async ({ page }) => {
  const tooltip = page.locator('#dynamic-tooltip');
  await tooltip.evaluate(element => {
    const parent = element.parentElement;
    element.remove();
    parent?.append(element);
  });

  await page.locator('#dynamic-anchor-a').hover();
  await expect(page.getByRole('tooltip', { name: 'Dynamic label' })).toBeVisible();
});

test('uses instant warm handoff between adjacent triggers', async ({ page }) => {
  await page.locator('#warm-one').hover();
  await expect(page.getByRole('tooltip', { name: 'Warm one' })).toBeVisible();

  await page.locator('#warm-two').hover();
  const nextPopup = page.getByRole('tooltip', { name: 'Warm two' });
  await expect(nextPopup).toBeVisible();
  await expect(nextPopup).toHaveClass(/tooltip-popup--instant/);
  await expect(page.getByRole('tooltip', { name: 'Warm one' })).toHaveCount(0);
});

test('removes tooltip motion when reduced motion is requested', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#aria-anchor').hover();
  const popup = page.getByRole('tooltip', { name: 'Supplementary label' });
  await expect(popup).toBeVisible();
  await expect
    .poll(() => popup.evaluate(element => getComputedStyle(element).animationName))
    .toBe('none');

  await page.mouse.move(600, 500);
  await expect(popup).toHaveCount(0);
});

test.describe('touch input', () => {
  test.use({ hasTouch: true });

  test('does not open a visual-only tooltip after tapping @pr-critical', async ({ page }) => {
    await page.locator('#touch-anchor').tap();
    await expect(page.getByRole('tooltip', { name: 'Touch should not open' })).toHaveCount(0);
  });
});

test('Tab links a nested button to the tooltip and Escape preserves existing descriptions @cross-browser', async ({
  page,
}) => {
  const button = page.getByRole('button', { name: 'Details', exact: true });
  await button.evaluate(el => el.setAttribute('aria-describedby', 'existing-description'));
  await page.locator('#before-nested').focus();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  const tip = page.getByRole('tooltip', { name: 'Extra details' });
  await expect(tip).toBeVisible();
  await expect(button).toHaveAccessibleDescription('Existing description Extra details');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-describedby', 'existing-description');
});

test('pointer can rest over a tooltip and leave it with reduced motion @cross-browser', async ({
  page,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#multiline-anchor').hover();
  const popup = page.getByRole('tooltip');
  await waitForPopupPosition(popup);
  await popup.hover();
  await page.clock.runFor(1000);
  await expect(popup).toBeVisible();
  await page.mouse.move(600, 300);
  await expect(popup).toHaveCount(0);
});
