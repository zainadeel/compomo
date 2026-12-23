import { expect, type Locator } from '@playwright/test';

export type SelectionPaint = 'brand' | 'brand-edge' | 'inactive';

const PAINT_TOKENS: Record<SelectionPaint, { background: string; text: string }> = {
  brand: { background: '--color-background-faint-brand', text: '--color-foreground-primary' },
  'brand-edge': {
    background: '--color-background-bold-brand',
    text: '--color-foreground-on-bold-background-primary',
  },
  inactive: {
    background: '--color-background-faint-neutral',
    text: '--color-foreground-tertiary',
  },
};

/** A selected date or month is brand colored while it can be chosen and neutral otherwise. */
export async function expectSelectionPaint(cell: Locator, paint: SelectionPaint, label: string) {
  await expect(cell).toHaveAttribute('aria-selected', 'true');
  if (paint === 'inactive') await expect(cell).toBeDisabled();
  else await expect(cell).toBeEnabled();
  const colors = await cell.evaluate((element, tokens) => {
    const probe = document.createElement('span');
    document.body.append(probe);
    const resolve = (name: string) => {
      if (!getComputedStyle(probe).getPropertyValue(name).trim()) {
        throw new Error(`Missing token: ${name}`);
      }
      probe.style.color = `var(${name})`;
      return getComputedStyle(probe).color;
    };
    const expected = { background: resolve(tokens.background), text: resolve(tokens.text) };
    probe.remove();
    const text = element.querySelector('ds-text')!;
    return {
      expected: { ...expected, opacity: '1' },
      actual: {
        background: getComputedStyle(element).backgroundColor,
        text: getComputedStyle(text.firstElementChild ?? text).color,
        opacity: getComputedStyle(element).opacity,
      },
    };
  }, PAINT_TOKENS[paint]);
  expect(colors.actual, `${label} is painted ${paint}`).toEqual(colors.expected);
}
