import { expect, test } from '@playwright/test';
import { chromiumOnly } from './browser-tier';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.goto('/forms.html');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
});

test(
  'non-button selection, editing, popup, continuous, and drag targets never scale',
  chromiumOnly('interaction', 'The no-scale policy is a shared static interaction recipe.'),
  async ({ page }) => {
    const targets = [
      page.locator('#terms'),
      page.locator('#region .trigger'),
      page.locator('#tier [role="radio"]').first(),
      page.locator('#alerts'),
      page.locator('#slider-single input[type="range"]'),
      page.locator('#press-policy-swatch .swatch-picker__option').first(),
    ];

    for (const target of targets) {
      await target.scrollIntoViewIfNeeded();
      await expect(target).not.toHaveClass(/ds-control-press-scale/);
      const box = await target.boundingBox();
      expect(box).not.toBeNull();
      if (!box) continue;

      const before = await target.evaluate(element => ({
        scale: getComputedStyle(element).scale,
        width: element.getBoundingClientRect().width,
        height: element.getBoundingClientRect().height,
      }));
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      const pressed = await target.evaluate(element => ({
        scale: getComputedStyle(element).scale,
        width: element.getBoundingClientRect().width,
        height: element.getBoundingClientRect().height,
      }));
      expect(pressed).toEqual(before);
      await page.mouse.up();
    }
  }
);

test('submits, validates, and resets form-associated controls @pr-critical', async ({ page }) => {
  await page.locator('#submit').click();
  expect(
    await page.evaluate(() => (window as typeof window & { __submitted?: unknown }).__submitted)
  ).toBeUndefined();

  await page.locator('#email input').fill('person@example.com');
  await page.locator('#notes textarea').fill('Reviewed with the fleet manager.');
  await page.locator('#terms').click();
  await page.locator('#region').evaluate((element: HTMLDsSelectElement) => {
    element.value = 'ca';
  });
  await page.locator('#tier [data-radio-item]').first().click();
  await page.locator('#alert-fieldset').evaluate((element: HTMLFieldSetElement) => {
    element.disabled = true;
  });
  await expect(page.locator('#alerts')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('#alert-fieldset').evaluate((element: HTMLFieldSetElement) => {
    element.disabled = false;
  });
  await expect(page.locator('#alerts')).not.toHaveAttribute('aria-disabled', 'true');
  await page.locator('#alerts').evaluate((element: HTMLDsSwitchElement) => {
    element.click();
  });
  await page.locator('#submit').click();

  await expect
    .poll(() =>
      page.evaluate(() => (window as typeof window & { __submitted?: unknown }).__submitted)
    )
    .toEqual({
      email: 'person@example.com',
      notes: 'Reviewed with the fleet manager.',
      terms: 'accepted',
      region: 'ca',
      tier: 'standard',
      alerts: 'enabled',
    });

  await page.locator('#reset').click();
  await expect(page.locator('#email input')).toHaveValue('');
  await expect(page.locator('#notes textarea')).toHaveValue('');
  await expect(page.locator('#terms')).toHaveAttribute('aria-checked', 'false');
});

test('textarea composes with field and preserves multiline form behavior', async ({ page }) => {
  const field = page.locator('#notes-field');
  const textarea = page.locator('#notes');
  const nativeTextarea = textarea.locator('textarea');
  const label = field.locator('label');

  await expect(label).toHaveAttribute('for', 'notes-control');
  await expect(nativeTextarea).toHaveAttribute('id', 'notes-control');
  await expect(nativeTextarea).toHaveAttribute('aria-labelledby', 'notes-control-label');
  await expect(nativeTextarea).toHaveAttribute('aria-describedby', 'notes-control-description');
  await expect(nativeTextarea).toHaveAttribute('rows', '3');
  await expect(nativeTextarea).toHaveCSS('resize', 'vertical');
  const resizeInset = await textarea.evaluate(element => {
    const control = element
      .querySelector<HTMLElement>('.textarea-control')!
      .getBoundingClientRect();
    const native = element.querySelector<HTMLTextAreaElement>('textarea')!.getBoundingClientRect();
    return {
      bottom: control.bottom - native.bottom,
      right: control.right - native.right,
    };
  });
  expect(resizeInset).toEqual({ bottom: 2, right: 2 });

  await label.click();
  await expect(nativeTextarea).toBeFocused();
  const focusBorder = await textarea.locator('.textarea-control').evaluate(element => ({
    width: getComputedStyle(element).getPropertyValue('--ds-interaction-border-width').trim(),
    color: getComputedStyle(element).getPropertyValue('--ds-interaction-border-color').trim(),
    expectedColor: getComputedStyle(element).getPropertyValue('--color-border-bold-brand').trim(),
  }));
  expect(focusBorder.width).toContain('3 / 16');
  expect(focusBorder.color).toBe(focusBorder.expectedColor);
  await nativeTextarea.fill('First line\nSecond line');
  await expect(textarea).toHaveJSProperty('value', 'First line\nSecond line');
  await expect(textarea).toHaveAttribute('data-filled', '');
  await expect(textarea).toHaveAttribute('data-dirty', '');

  await page.locator('#terms').focus();
  await expect(textarea).toHaveAttribute('data-touched', '');
  await expect(textarea).not.toHaveAttribute('data-focused');

  await field.evaluate((element: HTMLDsFieldElement) => {
    element.error = true;
    element.errorMessage = 'Add review notes.';
  });
  await expect(nativeTextarea).toHaveAttribute('aria-invalid', 'true');
  await expect(nativeTextarea).toHaveAttribute('aria-describedby', 'notes-control-error');
  await expect(textarea.locator('.textarea-control')).toHaveClass(/textarea-control--error/);
});

test('textarea read-only and inactive states follow form submission semantics', async ({
  page,
}) => {
  const readOnly = page.locator('#textarea-readonly');
  const inactive = page.locator('#textarea-inactive');

  await expect(readOnly.locator('textarea')).toHaveAttribute('readonly', '');
  await readOnly.locator('textarea').focus();
  await expect(readOnly.locator('textarea')).toBeFocused();
  await expect(inactive.locator('textarea')).toBeDisabled();
  await expect
    .poll(() =>
      page
        .locator('#textarea-state-form')
        .evaluate(form => Object.fromEntries(new FormData(form as HTMLFormElement).entries()))
    )
    .toEqual({ 'readonly-note': 'Kept note' });

  await readOnly.evaluate((element: HTMLDsTextareaElement) => {
    element.readOnly = false;
    element.value = 'Changed note';
  });
  await page.locator('#textarea-reset').click();
  await expect(readOnly.locator('textarea')).toHaveValue('Kept note');
});

test('field associates one control with its label, guidance, error, and interaction state', async ({
  page,
}) => {
  const field = page.locator('#email-field');
  const input = page.locator('#email');
  const nativeInput = input.locator('input');
  const label = field.locator('label');
  const description = field.locator('.field__description .ds-text__element');

  await expect(label).toHaveAttribute('for', 'email-control');
  await expect(label).toHaveAttribute('id', 'email-control-label');
  await expect(nativeInput).toHaveAttribute('id', 'email-control');
  await expect(nativeInput).toHaveAttribute('aria-labelledby', 'email-control-label');
  await expect(description).toHaveAttribute('id', 'email-control-description');
  await expect(nativeInput).toHaveAttribute('aria-describedby', 'email-control-description');
  await expect(field).toHaveAttribute('data-required', '');

  await label.click();
  await expect(nativeInput).toBeFocused();
  await expect(field).toHaveAttribute('data-focused', '');

  await nativeInput.fill('person@example.com');
  await expect(field).toHaveAttribute('data-filled', '');
  await expect(field).toHaveAttribute('data-dirty', '');

  await page.locator('#terms').focus();
  await expect(field).toHaveAttribute('data-touched', '');
  await expect(field).not.toHaveAttribute('data-focused');

  await field.evaluate((element: HTMLDsFieldElement) => {
    element.error = true;
    element.errorMessage = 'Enter a valid work email.';
  });
  await expect(field).toHaveAttribute('data-invalid', '');
  await expect(nativeInput).toHaveAttribute('aria-invalid', 'true');
  await expect(description).toHaveCount(0);
  await expect(nativeInput).toHaveAttribute('aria-describedby', 'email-control-error');
  await expect(field.getByRole('alert')).toHaveText('Enter a valid work email.');
  await expect(input.locator('.input-control')).toHaveClass(/input-control--error/);

  await field.evaluate((element: HTMLDsFieldElement) => {
    element.error = false;
  });
  await expect(field.getByRole('alert')).toHaveCount(0);
  await expect(field.locator('.field__description .ds-text__element')).toHaveText(
    'Use your work email address.'
  );
  await expect(nativeInput).toHaveAttribute('aria-describedby', 'email-control-description');
});

test('field can omit the visible label when the control already has an accessible name', async ({
  page,
}) => {
  await page.evaluate(() => {
    const field = document.createElement('ds-field');
    field.id = 'heading-named-field';
    field.setAttribute('field-id', 'heading-named-control');
    const input = document.createElement('ds-input');
    input.id = 'heading-named-input';
    input.setAttribute('aria-label', 'Name');
    input.setAttribute('placeholder', 'Enter a unique name');
    field.append(input);
    document.body.append(field);
  });

  const field = page.locator('#heading-named-field');
  const nativeInput = page.locator('#heading-named-input input');

  await expect(field.locator('.field__label')).toHaveCount(0);
  await expect(nativeInput).toHaveAccessibleName('Name');
  await expect(nativeInput).not.toHaveAttribute('aria-labelledby');

  await field.evaluate((element: HTMLDsFieldElement) => {
    element.error = true;
    element.errorMessage = 'View name is required.';
  });
  await expect(nativeInput).toHaveAttribute('aria-invalid', 'true');
  await expect(nativeInput).toHaveAttribute('aria-describedby', 'heading-named-control-error');
  await expect(field.getByRole('alert')).toHaveText('View name is required.');
});

test('field relocates a control mounted after its initial render @cross-browser', async ({
  page,
}) => {
  await page.evaluate(() => {
    const field = document.createElement('ds-field');
    field.id = 'late-field';
    field.setAttribute('label', 'Late field');
    field.setAttribute('description', 'Mounted after the field is ready.');
    field.setAttribute('field-id', 'late-control');
    document.body.append(field);
  });

  const field = page.locator('#late-field');
  await expect(field.locator('.field__description')).toHaveText(
    'Mounted after the field is ready.'
  );

  await field.evaluate(element => {
    const input = document.createElement('ds-input');
    input.id = 'late-input';
    input.setAttribute('placeholder', 'Late control');
    element.append(input);
  });

  const input = page.locator('#late-input');
  await expect(field.locator('.field__control > #late-input')).toHaveCount(1);
  await expect(input.locator('input')).toHaveAttribute('id', 'late-control');
  await expect(input.locator('input')).toHaveAttribute('aria-labelledby', 'late-control-label');
  await expect(input.locator('input')).toHaveAttribute(
    'aria-describedby',
    'late-control-description'
  );
  await expect
    .poll(() =>
      field.locator(':scope > .field').evaluate(element =>
        Array.from(element.children).map(child => {
          if (child.classList.contains('field__label')) return 'label';
          if (child.classList.contains('field__control')) return 'control';
          if (
            child.classList.contains('field__description') ||
            child.querySelector('.field__description')
          )
            return 'description';
          return child.tagName.toLowerCase();
        })
      )
    )
    .toEqual(['label', 'control', 'description']);
});

test('input read-only state remains focusable and submittable without a clear action', async ({
  page,
}) => {
  const input = page.locator('#input-readonly');
  const nativeInput = input.locator('input');

  await expect(input).toHaveAttribute('data-readonly', '');
  await expect(input).toHaveAttribute('data-filled', '');
  await expect(nativeInput).toHaveAttribute('readonly', '');
  await nativeInput.focus();
  await expect(nativeInput).toBeFocused();
  await expect(input).toHaveAttribute('data-focused', '');
  await expect
    .poll(() =>
      page
        .locator('#readonly-input-form')
        .evaluate(form => new FormData(form as HTMLFormElement).get('readonly-input'))
    )
    .toBe('Kept value');
});

test('number input preserves native semantics, constraints, stepping, and form value', async ({
  page,
}) => {
  const input = page.locator('#input-number');
  const nativeInput = input.getByRole('spinbutton', { name: 'Exact quantity' });

  await expect(nativeInput).toHaveAttribute('type', 'number');
  await expect(nativeInput).toHaveAttribute('min', '0');
  await expect(nativeInput).toHaveAttribute('max', '10');
  await expect(nativeInput).toHaveAttribute('step', '0.5');
  await expect(nativeInput).toHaveAccessibleName('Exact quantity');
  const increment = input.getByRole('button', { name: 'Increase value' });
  const decrement = input.getByRole('button', { name: 'Decrease value' });

  await increment.click();
  await expect(nativeInput).toHaveValue('5.5');
  await expect(nativeInput).toBeFocused();
  await decrement.click();
  await expect(nativeInput).toHaveValue('5');

  await nativeInput.fill('7.5');
  await nativeInput.press('ArrowUp');
  await expect(nativeInput).toHaveValue('8');
  await expect
    .poll(() =>
      page
        .locator('#number-input-form')
        .evaluate(form => new FormData(form as HTMLFormElement).get('quantity'))
    )
    .toBe('8');

  await nativeInput.fill('12');
  expect(
    await nativeInput.evaluate(element => (element as HTMLInputElement).validity.rangeOverflow)
  ).toBe(true);
  expect(
    await page
      .locator('#number-input-form')
      .evaluate(form => (form as HTMLFormElement).checkValidity())
  ).toBe(false);

  await nativeInput.fill('10');
  await expect(increment).toBeDisabled();
  await expect(decrement).toBeEnabled();
  await nativeInput.fill('0');
  await expect(decrement).toBeDisabled();
  await expect(increment).toBeEnabled();
  await nativeInput.press('Tab');
  await expect(increment).toBeFocused();
  await increment.press('Enter');
  await expect(nativeInput).toHaveValue('0.5');
  await expect(nativeInput).toBeFocused();
});

test('number stepper uses plus then minus inset buttons opposite the value @cross-browser', async ({
  page,
}) => {
  for (const size of ['lg', 'md', 'sm', 'xs']) {
    for (const [id, alignment] of [
      ['input-number', 'start'],
      ['input-number-end', 'end'],
    ] as const) {
      await page.locator(`#${id}`).evaluate((element: HTMLDsInputElement, value) => {
        element.size = value as HTMLDsInputElement['size'];
      }, size);
      await expect(page.locator(`#${id}`)).toHaveClass(new RegExp(`ds-control--${size}`));
      const geometry = await page.locator(`#${id}`).evaluate(element => {
        const control = element
          .querySelector<HTMLElement>('.input-control')!
          .getBoundingClientRect();
        const input = element.querySelector<HTMLInputElement>('input')!;
        const inputRect = input.getBoundingClientRect();
        const stepper = element
          .querySelector<HTMLElement>('.input-control__number-stepper')!
          .getBoundingClientRect();
        const buttons = [
          ...element.querySelectorAll<HTMLElement>('.input-control__number-step'),
        ].map(button => button.getBoundingClientRect());
        const divider = element
          .querySelector<HTMLElement>('.input-control__number-stepper ds-divider')!
          .getBoundingClientRect();
        return {
          control: {
            left: control.left,
            right: control.right,
            top: control.top,
            bottom: control.bottom,
          },
          input: {
            left: inputRect.left,
            right: inputRect.right,
            textAlign: getComputedStyle(input).textAlign,
          },
          stepper: {
            left: stepper.left,
            right: stepper.right,
            top: stepper.top,
            bottom: stepper.bottom,
          },
          buttons: buttons.map(button => ({
            left: button.left,
            right: button.right,
            top: button.top,
            height: button.height,
            width: button.width,
          })),
          divider: { left: divider.left, right: divider.right },
          icons: [
            ...element.querySelectorAll<HTMLDsIconElement>('.input-control__number-step ds-icon'),
          ].map(icon => icon.name),
        };
      });

      expect(geometry.input.textAlign).toBe(alignment);
      expect(geometry.stepper.top - geometry.control.top).toBeCloseTo(2, 5);
      expect(geometry.control.bottom - geometry.stepper.bottom).toBeCloseTo(2, 5);
      expect(geometry.icons).toEqual(['Plus', 'Minus']);
      expect(geometry.buttons[0].right).toBeLessThan(geometry.buttons[1].left);
      const edgeInset = geometry.stepper.top - geometry.control.top;
      expect(geometry.divider.left - geometry.buttons[0].right).toBeCloseTo(edgeInset, 5);
      expect(geometry.buttons[1].left - geometry.divider.right).toBeCloseTo(edgeInset, 5);
      for (const button of geometry.buttons) {
        expect(button.top).toBeCloseTo(geometry.stepper.top, 5);
        expect(button.height).toBeCloseTo(geometry.control.bottom - geometry.control.top - 4, 5);
        expect(button.width).toBeCloseTo(button.height, 5);
      }
      if (alignment === 'start') {
        expect(geometry.control.right - geometry.stepper.right).toBeCloseTo(2, 5);
        expect(geometry.stepper.left).toBeGreaterThanOrEqual(geometry.input.right);
      } else {
        expect(geometry.stepper.left - geometry.control.left).toBeCloseTo(2, 5);
        expect(geometry.stepper.right).toBeLessThanOrEqual(geometry.input.left);
      }
    }
  }
});

test('number fields can omit steppers without changing numeric entry or value', async ({
  page,
}) => {
  const input = page.locator('#input-number');
  const nativeInput = input.getByRole('spinbutton');
  await input.evaluate((element: HTMLDsInputElement) => {
    element.showStepper = false;
  });
  await expect(input.getByRole('button')).toHaveCount(0);
  await expect(nativeInput).toHaveValue('5');
  await nativeInput.fill('7.5');
  await expect(input).toHaveJSProperty('value', '7.5');
  await expect
    .poll(() =>
      page
        .locator('#number-input-form')
        .evaluate(form => new FormData(form as HTMLFormElement).get('quantity'))
    )
    .toBe('7.5');
  await expect(nativeInput).toHaveAttribute('step', '0.5');
  await input.evaluate((element: HTMLDsInputElement) => {
    element.showStepper = true;
  });
  await expect(input.getByRole('button')).toHaveCount(2);
  await expect(nativeInput).toHaveValue('7.5');

  for (const state of ['readOnly', 'disabled'] as const) {
    await input.evaluate((element: HTMLDsInputElement, state) => {
      element[state] = true;
    }, state);
    await expect(input.getByRole('button', { name: 'Increase value' })).toBeDisabled();
    await expect(input.getByRole('button', { name: 'Decrease value' })).toBeDisabled();
    await input.evaluate((element: HTMLDsInputElement, state) => {
      element[state] = false;
    }, state);
  }
});

test('input follows shared control density, focus, and search-clear recipes', async ({ page }) => {
  const expected = {
    lg: { height: 40, icon: 24, textClass: 'ds-text--body-large' },
    md: { height: 32, icon: 20, textClass: 'ds-text--body-medium' },
    sm: { height: 24, icon: 16, textClass: 'ds-text--body-small' },
    xs: { height: 16, icon: 12, textClass: 'ds-text--caption' },
  } as const;

  for (const [size, dimensions] of Object.entries(expected)) {
    const input = page.locator(`#input-${size}`);
    const actual = await input.evaluate(element => {
      const control = element.querySelector<HTMLElement>('.input-control')!;
      const prefix = element.querySelector<HTMLElement>('.input-control__prefix')!;
      const nativeInput = element.querySelector<HTMLInputElement>('input')!;
      return {
        height: Math.round(control.getBoundingClientRect().height),
        icon: Math.round(prefix.getBoundingClientRect().width),
        classes: [...nativeInput.classList],
        border: getComputedStyle(control, '::after').boxShadow,
      };
    });

    expect(actual).toMatchObject({
      height: dimensions.height,
      icon: dimensions.icon,
    });
    expect(actual.border).toContain('1px');
    expect(actual.classes).toContain(dimensions.textClass);
  }

  const nativeInput = page.locator('#input-md input');
  await nativeInput.focus();
  const activeBorder = await page.locator('#input-md .input-control').evaluate(element => ({
    width: getComputedStyle(element).getPropertyValue('--ds-interaction-border-width').trim(),
    color: getComputedStyle(element).getPropertyValue('--ds-interaction-border-color').trim(),
    expectedColor: getComputedStyle(element).getPropertyValue('--color-border-bold-brand').trim(),
    shadow: getComputedStyle(element, '::after').boxShadow,
  }));
  expect(activeBorder.width).toContain('3 / 16');
  expect(activeBorder.color).toBe(activeBorder.expectedColor);
  expect(activeBorder.shadow).toContain('1.5px');

  const search = page.locator('#input-search');
  await expect(search.locator('input')).toHaveAttribute('autocomplete', 'off');
  await expect(search.locator('input')).toHaveAttribute('autocapitalize', 'none');
  await expect(search.locator('input')).toHaveAttribute('autocorrect', 'off');
  await expect(search.locator('input')).toHaveAttribute('spellcheck', 'false');
  await search.evaluate((element: HTMLDsInputElement) => {
    element.ariaControls = 'search-results';
    element.ariaActiveDescendant = 'search-result-2';
  });
  await expect(search.locator('input')).toHaveAttribute('aria-controls', 'search-results');
  await expect(search.locator('input')).toHaveAttribute('aria-activedescendant', 'search-result-2');
  await search.evaluate((element: HTMLDsInputElement) => {
    element.hasInteractionFill = false;
  });
  await expect(search.locator('.input-control')).not.toHaveClass(/ds-interaction-fill/);
  await expect(search.locator('ds-button-unfilled')).toHaveCount(1);
  await expect(search.locator('ds-button-unfilled')).toHaveJSProperty('icon', 'CrossCircle');
  await expect(search.locator('ds-button-unfilled ds-icon svg')).toBeVisible();
  await page.evaluate(() => {
    const buttonStyles = [...document.querySelectorAll('style')].find(style =>
      style.textContent?.includes('.ds-button-host--icon')
    );
    if (!buttonStyles) throw new Error('ButtonUnfilled styles were not rendered');

    // Consumer bundles can hydrate ButtonUnfilled after Input. Keep the nested
    // clear action centered even when the generic hug alignment cascades last.
    document.head.append(buttonStyles);
  });
  for (const id of ['input-search', 'input-search-sm', 'input-search-xs']) {
    const clearAlignment = await page.locator(`#${id}`).evaluate(element => {
      const control = element.querySelector<HTMLElement>('.input-control')!.getBoundingClientRect();
      const clearAction = element.querySelector<HTMLElement>('ds-button-unfilled')!;
      const clear = clearAction.getBoundingClientRect();
      const glyph = clearAction.querySelector<HTMLElement>('ds-icon')!.getBoundingClientRect();
      return {
        alignSelf: getComputedStyle(clearAction).alignSelf,
        action: {
          top: clear.top - control.top,
          right: control.right - clear.right,
          bottom: control.bottom - clear.bottom,
        },
        glyph: {
          top: glyph.top - control.top,
          right: control.right - glyph.right,
          bottom: control.bottom - glyph.bottom,
        },
      };
    });
    expect(clearAlignment.alignSelf).toBe('center');
    expect(clearAlignment.action.right).toBe(clearAlignment.action.top);
    expect(clearAlignment.action.right).toBe(clearAlignment.action.bottom);
    expect(clearAlignment.glyph.right).toBe(clearAlignment.glyph.top);
    expect(clearAlignment.glyph.right).toBe(clearAlignment.glyph.bottom);
  }
  await search.locator('ds-button-unfilled button').click();
  await expect(search.locator('input')).toHaveValue('');
  await expect(search.locator('input')).toBeFocused();
  await expect(search.locator('ds-button-unfilled')).toHaveCount(0);
});

test('input prefix slot hugs compact leading units without replacing the field name', async ({
  page,
}) => {
  const input = page.locator('#input-prefix');
  const prefix = input.locator('.input-control__prefix-text');
  const nativeInput = input.locator('input');

  await expect(prefix).toHaveText('USD');
  await expect(prefix).toHaveClass(/ds-control-label-box/);
  await expect(prefix).not.toHaveClass(/input-control__prefix-text--empty/);
  await expect(input.locator('ds-divider')).toHaveCount(0);
  await expect(nativeInput).toHaveAccessibleName('Amount in USD');

  const paint = await input.evaluate(element => {
    const prefixText = element.querySelector<HTMLElement>('.input-control__prefix-text')!;
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-foreground-secondary)';
    element.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return {
      color: getComputedStyle(prefixText).color,
      expected,
      width: Math.round(prefixText.getBoundingClientRect().width),
    };
  });
  expect(paint.color).toBe(paint.expected);
  expect(paint.width).toBeGreaterThan(20);

  await expect(page.locator('#input-md .input-control__prefix-text')).toHaveClass(
    /input-control__prefix-text--empty/
  );
});

test(
  'input prefix and suffix selects use inset trigger geometry without changing the menu',
  chromiumOnly(
    'layout-geometry',
    'Joined-field inset hosting is token-backed geometry shared by Input and Select.'
  ),
  async ({ page }) => {
    const measureHostedSelect = async (inputSelector: string, edge: 'left' | 'right') => {
      const input = page.locator(inputSelector);
      const select = input.locator('ds-select');
      const trigger = select.getByRole('combobox');
      const control = input.locator('.input-control');
      const slot = input.locator(
        edge === 'left' ? '.input-control__prefix-text' : '.input-control__suffix'
      );

      await expect(select).toHaveJSProperty('isInset', true);
      await expect(select).toHaveJSProperty('hasBorder', false);
      await expect(select).toHaveJSProperty('allowClear', false);
      await expect(select).toHaveJSProperty('indicator', 'up-down');
      await expect(select).toHaveJSProperty('neutralTrigger', true);
      await expect(select).toHaveJSProperty('rounded', false);
      await expect(select).toHaveJSProperty('width', 'hug');
      await expect
        .poll(() =>
          select
            .locator('.trigger__chevron ds-icon')
            .evaluate(element => (element as HTMLElement & { name: string }).name)
        )
        .toBe('ChevronUpDown');
      await expect(trigger).toHaveClass(/ds-control--inset(?:\s|$)/);
      await expect(trigger).not.toHaveClass(/ds-control--inset-double/);
      await expect(trigger).not.toHaveClass(/trigger--has-value/);
      await expect(trigger).not.toHaveClass(/trigger--rounded/);
      await expect(trigger).not.toHaveClass(/trigger--bordered/);
      await expect(slot).toHaveClass(/--control/);
      await expect(slot).not.toHaveClass(/ds-control-label-box/);
      await expect(control).toHaveClass(
        edge === 'left' ? /input-control--prefix-control/ : /input-control--suffix-control/
      );
      const divider = slot.locator('ds-divider');
      await expect(divider).toHaveCount(1);
      await expect(divider).toHaveJSProperty('orientation', 'vertical');
      await expect(divider).toHaveJSProperty('length', 'var(--ds-control-icon)');

      const inset = await page.evaluate(
        ({ inputSel, edgeName }) => {
          const host = document.querySelector(inputSel)!;
          const frame = host.querySelector<HTMLElement>('.input-control')!;
          const button = host.querySelector<HTMLElement>('ds-select .trigger')!;
          const label = host.querySelector<HTMLElement>('ds-select .trigger__label-box')!;
          const divider = host.querySelector<HTMLElement>('ds-divider')!;
          const nativeInput = host.querySelector<HTMLElement>('input')!;
          const frameBox = frame.getBoundingClientRect();
          const buttonBox = button.getBoundingClientRect();
          const dividerBox = divider.getBoundingClientRect();
          const inputBox = nativeInput.getBoundingClientRect();
          const probe = document.createElement('span');
          probe.style.color = 'var(--color-foreground-secondary)';
          host.append(probe);
          const secondary = getComputedStyle(probe).color;
          probe.style.color = 'var(--color-foreground-primary)';
          const primary = getComputedStyle(probe).color;
          probe.remove();
          const metric = document.createElement('div');
          metric.style.height = 'var(--ds-control-icon)';
          frame.append(metric);
          const iconHeight = metric.getBoundingClientRect().height;
          metric.style.height = 'var(--dimension-space-025)';
          const insetPad = metric.getBoundingClientRect().height;
          metric.style.height = 'var(--ds-control-padding-inline)';
          const paddingInline = metric.getBoundingClientRect().height;
          metric.remove();
          return {
            height: buttonBox.height,
            top: buttonBox.top - frameBox.top,
            bottom: frameBox.bottom - buttonBox.bottom,
            start:
              edgeName === 'left'
                ? buttonBox.left - frameBox.left
                : frameBox.right - buttonBox.right,
            labelColor: getComputedStyle(label).color,
            secondary,
            primary,
            dividerHeight: dividerBox.height,
            iconHeight,
            insetPad,
            paddingInline,
            dividerTop: dividerBox.top - frameBox.top,
            dividerBottom: frameBox.bottom - dividerBox.bottom,
            dividerToControl:
              edgeName === 'left'
                ? dividerBox.left - buttonBox.right
                : buttonBox.left - dividerBox.right,
            dividerToValue:
              edgeName === 'left'
                ? inputBox.left - dividerBox.right
                : dividerBox.left - inputBox.right,
          };
        },
        { inputSel: inputSelector, edgeName: edge }
      );
      expect(inset.height).toBeCloseTo(28, 1);
      expect(inset.top).toBeCloseTo(2, 1);
      expect(inset.bottom).toBeCloseTo(2, 1);
      expect(inset.labelColor).toBe(inset.secondary);
      expect(inset.labelColor).not.toBe(inset.primary);
      expect(inset.start).toBeCloseTo(2, 1);
      expect(inset.dividerHeight).toBeCloseTo(inset.iconHeight, 1);
      expect(inset.dividerToControl).toBeCloseTo(inset.insetPad, 1);
      expect(inset.dividerToValue).toBeCloseTo(inset.paddingInline, 1);

      await trigger.click();
      const option = select.locator('.select-option').first();
      await expect(option).toBeVisible();
      await expect(option).toHaveCSS('height', '32px');
      await expect(option).not.toHaveClass(/ds-control--inset/);
      await expect(select.locator('.select-popup')).not.toHaveClass(/ds-control--inset/);
      await expect(select.locator('.select-popup')).not.toHaveCSS('border-radius', '9999px');
      await expect(select.getByRole('option', { selected: true })).toHaveCount(1);
      await expect(select.getByRole('button', { name: 'Clear' })).toHaveCount(0);
      await page.keyboard.press('Escape');
    };

    await measureHostedSelect('#input-prefix-select', 'left');
    await measureHostedSelect('#input-suffix-select', 'right');
  }
);

test('password fields toggle visibility with the inset trailing action', async ({ page }) => {
  const field = page.locator('#input-password');
  const native = field.locator('input');
  const show = field.getByRole('button', { name: 'Show password' });

  await expect(native).toHaveAttribute('type', 'password');
  await expect(native).toHaveValue('secret-value');
  await expect(field.locator('ds-button-unfilled')).toHaveJSProperty('icon', 'Eye');
  await expect(field.locator('ds-button-unfilled')).toHaveJSProperty('hasBorder', false);
  await expect(field.locator('ds-button-unfilled')).toHaveJSProperty('isInset', true);
  await expect(field.locator('ds-button-unfilled')).toHaveJSProperty('rounded', false);

  await show.click();
  await expect(native).toHaveAttribute('type', 'text');
  await expect(native).toHaveValue('secret-value');
  await expect(native).toBeFocused();
  await expect(field.locator('ds-button-unfilled')).toHaveJSProperty('icon', 'EyeStrikethrough');

  await field.getByRole('button', { name: 'Hide password' }).click();
  await expect(native).toHaveAttribute('type', 'password');
  await expect(native).toBeFocused();
});

test(
  'borderless supporting copy aligns with control text instead of the resting border box',
  chromiumOnly(
    'layout-geometry',
    'Borderless supporting-copy inset is token-backed field-stack geometry.'
  ),
  async ({ page }) => {
    const readEdges = (host: string, controlSelector: string, messageSelector: string) =>
      page.locator(host).evaluate(
        (element, selectors) => {
          const control = element.querySelector<HTMLElement>(selectors.control)!;
          const message = element.querySelector<HTMLElement>(selectors.message)!;
          const controlStart =
            control.getBoundingClientRect().left +
            Number.parseFloat(getComputedStyle(control).paddingInlineStart);
          const messageStart =
            message.getBoundingClientRect().left +
            Number.parseFloat(getComputedStyle(message).paddingInlineStart);
          return {
            controlStart,
            messageStart,
            messagePadding: Number.parseFloat(getComputedStyle(message).paddingInlineStart),
          };
        },
        { control: controlSelector, message: messageSelector }
      );

    await expect(page.locator('#input-borderless-error')).toHaveClass(
      /ds-field-stack--supporting-inset/
    );
    const borderless = await readEdges('#input-borderless-error', 'input', '.error-text');
    expect(borderless.messagePadding).toBeGreaterThan(0);
    expect(borderless.messageStart).toBeCloseTo(borderless.controlStart, 0);

    const bordered = await readEdges('#input-bordered-error', 'input', '.error-text');
    expect(bordered.messagePadding).toBe(0);
    expect(bordered.messageStart).toBeLessThan(bordered.controlStart - 4);

    await expect(page.locator('#field-borderless-helper .field')).toHaveClass(
      /ds-field-stack--supporting-inset/
    );
    const field = await readEdges('#field-borderless-helper', 'input', '.field__description');
    expect(field.messagePadding).toBeGreaterThan(0);
    expect(field.messageStart).toBeCloseTo(field.controlStart, 0);
  }
);

test('date and time inputs follow Input density, body text, and form association @cross-browser', async ({
  page,
}) => {
  const expected = {
    lg: { height: 40, button: 36, textClass: 'ds-text--body-large' },
    md: { height: 32, button: 28, textClass: 'ds-text--body-medium' },
    sm: { height: 24, button: 20, textClass: 'ds-text--body-small' },
    xs: { height: 16, button: 12, textClass: 'ds-text--caption' },
  } as const;

  for (const [size, dimensions] of Object.entries(expected)) {
    const input = page.locator(`#input-date-${size}`);
    const actual = await input.evaluate(element => {
      const control = element.querySelector<HTMLElement>('.input-control')!;
      const calendar = element.querySelector<HTMLElement>('ds-button-unfilled')!;
      const nativeInput = element.querySelector<HTMLInputElement>('input')!;
      const nativeStyles = getComputedStyle(nativeInput);
      return {
        height: Math.round(control.getBoundingClientRect().height),
        button: Math.round(calendar.getBoundingClientRect().height),
        type: nativeInput.type,
        value: nativeInput.value,
        classes: [...nativeInput.classList],
        typography: {
          fontSize: nativeStyles.fontSize,
          fontWeight: nativeStyles.fontWeight,
          lineHeight: nativeStyles.lineHeight,
          letterSpacing: nativeStyles.letterSpacing,
          fontFamily: nativeStyles.fontFamily,
          paddingInlineStart: nativeStyles.paddingInlineStart,
        },
      };
    });

    expect(actual).toMatchObject({
      height: dimensions.height,
      button: dimensions.button,
      type: 'text',
      value: 'Sep 10, 2026',
    });
    expect(actual.classes).toContain(dimensions.textClass);
    expect(actual.classes).toContain('ds-control-label-box');
  }

  await page.evaluate(() => {
    const buttonStyles = [...document.querySelectorAll('style')].find(style =>
      style.textContent?.includes('.ds-button-host--icon')
    );
    if (!buttonStyles) throw new Error('ButtonUnfilled styles were not rendered');
    document.head.append(buttonStyles);
  });
  for (const id of ['input-date-lg', 'input-date-md', 'input-date-sm', 'input-date-xs']) {
    const calendarAlignment = await page.locator(`#${id}`).evaluate(element => {
      const control = element.querySelector<HTMLElement>('.input-control')!.getBoundingClientRect();
      const calendarAction = element.querySelector<HTMLElement>('ds-button-unfilled')!;
      const calendar = calendarAction.getBoundingClientRect();
      const glyph = calendarAction.querySelector<HTMLElement>('ds-icon')!.getBoundingClientRect();
      return {
        alignSelf: getComputedStyle(calendarAction).alignSelf,
        action: {
          top: calendar.top - control.top,
          right: control.right - calendar.right,
          bottom: control.bottom - calendar.bottom,
        },
        glyph: {
          top: glyph.top - control.top,
          right: control.right - glyph.right,
          bottom: control.bottom - glyph.bottom,
        },
      };
    });
    await expect(page.locator(`#${id} ds-button-unfilled`)).toHaveJSProperty('icon', 'Calendar');
    await expect(page.locator(`#${id} ds-button-unfilled`)).toHaveJSProperty('hasBorder', false);
    await expect(page.locator(`#${id} ds-button-unfilled`)).toHaveJSProperty('rounded', false);
    await expect(page.locator(`#${id} ds-button-unfilled`)).toHaveJSProperty('isInset', true);
    expect(calendarAlignment.alignSelf).toBe('center');
    expect(calendarAlignment.action.right).toBeCloseTo(calendarAlignment.action.top, 1);
    expect(calendarAlignment.action.right).toBeCloseTo(calendarAlignment.action.bottom, 1);
    expect(calendarAlignment.action.top).toBeCloseTo(2, 1);
    expect(calendarAlignment.glyph.right).toBeCloseTo(calendarAlignment.glyph.top, 1);
    expect(calendarAlignment.glyph.right).toBeCloseTo(calendarAlignment.glyph.bottom, 1);
  }

  const time = await page.locator('#input-time-md').evaluate(element => {
    const control = element.querySelector<HTMLElement>('.input-control')!;
    const clock = element.querySelector<HTMLElement>('ds-button-unfilled')!;
    const nativeInput = element.querySelector<HTMLInputElement>('input')!;
    return {
      height: Math.round(control.getBoundingClientRect().height),
      button: Math.round(clock.getBoundingClientRect().height),
      type: nativeInput.type,
      value: nativeInput.value,
      classes: [...nativeInput.classList],
    };
  });
  expect(time).toMatchObject({ height: 32, button: 28, type: 'text', value: '9:00 AM' });
  expect(time.classes).toContain('ds-text--body-medium');
  await expect(page.locator('#input-time-md ds-button-unfilled')).toHaveJSProperty('icon', 'Clock');
  await expect(page.locator('#input-time-md ds-button-unfilled')).toHaveJSProperty(
    'hasBorder',
    false
  );
  await expect(page.locator('#input-time-md ds-button-unfilled')).toHaveJSProperty(
    'rounded',
    false
  );
  await expect(page.locator('#input-time-md ds-button-unfilled')).toHaveJSProperty('isInset', true);
  await expect(
    page.locator('#input-time-md').getByRole('button', { name: 'Choose time' })
  ).toBeVisible();

  const timeAlignment = await page.locator('#input-time-md').evaluate(element => {
    const control = element.querySelector<HTMLElement>('.input-control')!.getBoundingClientRect();
    const clockAction = element.querySelector<HTMLElement>('ds-button-unfilled')!;
    const clock = clockAction.getBoundingClientRect();
    const glyph = clockAction.querySelector<HTMLElement>('ds-icon')!.getBoundingClientRect();
    return {
      alignSelf: getComputedStyle(clockAction).alignSelf,
      action: {
        top: clock.top - control.top,
        right: control.right - clock.right,
        bottom: control.bottom - clock.bottom,
      },
      glyph: {
        top: glyph.top - control.top,
        right: control.right - glyph.right,
        bottom: control.bottom - glyph.bottom,
      },
    };
  });
  expect(timeAlignment.alignSelf).toBe('center');
  expect(timeAlignment.action.right).toBeCloseTo(timeAlignment.action.top, 1);
  expect(timeAlignment.action.right).toBeCloseTo(timeAlignment.action.bottom, 1);
  expect(timeAlignment.action.top).toBeCloseTo(2, 1);
  expect(timeAlignment.glyph.right).toBeCloseTo(timeAlignment.glyph.top, 1);
  expect(timeAlignment.glyph.right).toBeCloseTo(timeAlignment.glyph.bottom, 1);

  await expect
    .poll(() =>
      page
        .locator('#datetime-input-form')
        .evaluate(form => Object.fromEntries(new FormData(form as HTMLFormElement)))
    )
    .toEqual({
      'start-date': '2026-09-10',
      'start-time': '09:00',
    });

  const dateField = page.locator('#input-date-md');
  await dateField.getByRole('button', { name: 'Choose date' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose date' });
  await expect(picker).toBeVisible();
  await expect(picker.locator('[data-date-option="2026-09-10"]')).toBeFocused();
  await expect(picker.locator('[data-date-option="2026-08-31"]')).toBeDisabled();
  await expect(picker.locator('[data-date-option="2026-10-01"]')).toBeDisabled();
  const pickerAlignment = await dateField.evaluate(element => {
    const control = element.querySelector<HTMLElement>('.input-control')!.getBoundingClientRect();
    const popup = element.querySelector<HTMLElement>('.input-date-popup')!.getBoundingClientRect();
    return { controlRight: control.right, popupRight: popup.right };
  });
  expect(pickerAlignment.popupRight).toBeCloseTo(pickerAlignment.controlRight, 1);
  await picker.locator('[data-date-option="2026-09-16"]').click();
  await expect(dateField.locator('ds-calendar')).toHaveCount(0);
  await expect(dateField.locator('input')).toHaveValue('Sep 16, 2026');
  await expect
    .poll(() =>
      page
        .locator('#datetime-input-form')
        .evaluate(form => Object.fromEntries(new FormData(form as HTMLFormElement)))
    )
    .toEqual({
      'start-date': '2026-09-16',
      'start-time': '09:00',
    });

  await dateField.locator('input').fill('9/11/2026');
  await dateField.locator('input').blur();
  await expect(dateField.locator('input')).toHaveValue('Sep 11, 2026');
  await expect
    .poll(() =>
      page
        .locator('#datetime-input-form')
        .evaluate(form => Object.fromEntries(new FormData(form as HTMLFormElement)))
    )
    .toEqual({
      'start-date': '2026-09-11',
      'start-time': '09:00',
    });

  const timeField = page.locator('#input-time-md');
  await timeField.getByRole('button', { name: 'Choose time' }).click();
  const timePicker = page.getByRole('dialog', { name: 'Choose time' });
  await expect(timePicker).toBeVisible();
  await expect(
    timePicker
      .getByRole('listbox', { name: 'Hour' })
      .getByRole('option', { name: '9', exact: true })
  ).toBeFocused();
  const timePickerAlignment = await timeField.evaluate(element => {
    const control = element.querySelector<HTMLElement>('.input-control')!.getBoundingClientRect();
    const popup = element.querySelector<HTMLElement>('.input-time-popup')!.getBoundingClientRect();
    return { controlRight: control.right, popupRight: popup.right };
  });
  expect(timePickerAlignment.popupRight).toBeCloseTo(timePickerAlignment.controlRight, 1);
  await expect(timePicker.locator('.time-picker-tile').first()).toHaveCSS('height', '32px');

  const hourList = timePicker.getByRole('listbox', { name: 'Hour' });
  await hourList.getByRole('option', { name: '1', exact: true }).focus();
  await page.keyboard.press('ArrowUp');
  await expect(hourList.getByRole('option', { name: '1', exact: true })).toBeFocused();
  await hourList.getByRole('option', { name: '12', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(hourList.getByRole('option', { name: '12', exact: true })).toBeFocused();

  const minuteList = timePicker.getByRole('listbox', { name: 'Minute' });
  await minuteList.getByRole('option', { name: '00', exact: true }).focus();
  await page.keyboard.press('ArrowUp');
  await expect(minuteList.getByRole('option', { name: '00', exact: true })).toBeFocused();
  await minuteList.getByRole('option', { name: '59', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(minuteList.getByRole('option', { name: '59', exact: true })).toBeFocused();

  await hourList.getByRole('option', { name: '10', exact: true }).click();
  await expect(timeField.locator('input')).toHaveValue('10:00 AM');
  await expect(timePicker).toBeVisible();
  await timeField.getByRole('button', { name: 'Choose time' }).click();
  await expect(timeField.locator('ds-time-picker')).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator('#datetime-input-form')
        .evaluate(form => Object.fromEntries(new FormData(form as HTMLFormElement)))
    )
    .toEqual({
      'start-date': '2026-09-11',
      'start-time': '10:00',
    });

  await timeField.locator('input').fill('1:15 PM');
  await timeField.locator('input').blur();
  await expect(timeField.locator('input')).toHaveValue('1:15 PM');
  await expect
    .poll(() =>
      page
        .locator('#datetime-input-form')
        .evaluate(form => Object.fromEntries(new FormData(form as HTMLFormElement)))
    )
    .toEqual({
      'start-date': '2026-09-11',
      'start-time': '13:15',
    });
});

test('date and time pickers close and ignore changes after becoming inactive @cross-browser', async ({
  page,
}) => {
  const timeField = page.locator('#input-time-md');
  await timeField.getByRole('button', { name: 'Choose time' }).click();
  await expect(page.getByRole('dialog', { name: 'Choose time' })).toBeVisible();

  await timeField.evaluate(element => {
    const control = element as HTMLDsInputTimeElement;
    control.disabled = true;
    element.querySelector('ds-time-picker')?.dispatchEvent(
      new CustomEvent('dsChange', {
        detail: '10:00',
        bubbles: true,
        composed: true,
      })
    );
  });
  await expect(timeField).toHaveJSProperty('value', '09:00');
  await expect(timeField.locator('ds-time-picker')).toHaveCount(0);

  const dateField = page.locator('#input-date-md');
  await dateField.getByRole('button', { name: 'Choose date' }).click();
  await expect(page.getByRole('dialog', { name: 'Choose date' })).toBeVisible();

  await dateField.evaluate(element => {
    const control = element as HTMLDsInputDateElement;
    control.readOnly = true;
    element.querySelector('ds-calendar')?.dispatchEvent(
      new CustomEvent('dsChange', {
        detail: '2026-09-16',
        bubbles: true,
        composed: true,
      })
    );
  });
  await expect(dateField).toHaveJSProperty('value', '2026-09-10');
  await expect(dateField.locator('ds-calendar')).toHaveCount(0);
});

test('time picker reaches bounded values and honors coarse steps @cross-browser', async ({
  page,
}) => {
  const timeField = page.locator('#input-time-md');
  await timeField.evaluate(element => {
    const control = element as HTMLDsInputTimeElement;
    control.value = '08:00';
    control.min = '09:30';
    control.max = '09:45';
    control.step = 60;
  });
  await timeField.getByRole('button', { name: 'Choose time' }).click();

  const picker = timeField.locator('ds-time-picker');
  await expect(picker.locator('[data-hour-option="9"]')).toBeEnabled();
  await expect(picker.locator('[data-minute-option="30"]')).toBeEnabled();
  await picker.locator('[data-hour-option="9"]').click();
  await expect(timeField).toHaveJSProperty('value', '09:30');
  await timeField.getByRole('button', { name: 'Choose time' }).click();
  await expect(picker).toHaveCount(0);

  await timeField.evaluate(element => {
    const control = element as HTMLDsInputTimeElement;
    control.value = '09:00';
    control.min = '';
    control.max = '';
    control.step = 3600;
  });
  await timeField.getByRole('button', { name: 'Choose time' }).click();
  await expect(timeField.locator('ds-time-picker [data-minute-option]')).toHaveCount(1);
  await expect(timeField.getByRole('option', { name: '00', exact: true })).toBeVisible();

  await timeField.locator('input').fill('9:30');
  await timeField.locator('input').blur();
  await expect(timeField).toHaveJSProperty('value', '09:00');
});

test('date and time constraints participate in form validity @cross-browser', async ({ page }) => {
  const form = page.locator('#datetime-input-form');
  const dateField = page.locator('#input-date-md');
  const timeField = page.locator('#input-time-md');

  await dateField.evaluate(element => {
    const control = element as HTMLDsInputDateElement;
    control.value = '2026-09-01';
    control.min = '2026-09-10';
  });
  await timeField.evaluate(element => {
    const control = element as HTMLDsInputTimeElement;
    control.value = '08:00';
    control.min = '09:00';
    control.max = '17:00';
    control.step = 60;
  });
  await expect.poll(() => form.evaluate(element => element.checkValidity())).toBe(false);

  await dateField.evaluate(element => {
    (element as HTMLDsInputDateElement).value = '2026-09-10';
  });
  await timeField.evaluate(element => {
    (element as HTMLDsInputTimeElement).value = '10:00';
  });
  await expect.poll(() => form.evaluate(element => element.checkValidity())).toBe(true);

  await timeField.evaluate(element => {
    const control = element as HTMLDsInputTimeElement;
    control.value = '09:30';
    control.step = 3600;
  });
  await expect.poll(() => form.evaluate(element => element.checkValidity())).toBe(false);

  await timeField.evaluate(element => {
    (element as HTMLDsInputTimeElement).value = '10:00';
  });
  await expect.poll(() => form.evaluate(element => element.checkValidity())).toBe(true);
});

test('input truncates single-line values and placeholder guidance when constrained', async ({
  page,
}) => {
  const host = page.locator('#input-md');
  const input = host.locator('input');

  await host.evaluate((element: HTMLDsInputElement) => {
    element.style.inlineSize = '120px';
    element.value = 'A long entered value that cannot fit';
    element.placeholder = 'A long placeholder that cannot fit';
  });

  await expect(input).toHaveCSS('text-overflow', 'ellipsis');
  await expect
    .poll(() => input.evaluate(element => element.scrollWidth > element.clientWidth))
    .toBe(true);
});

test(
  'select, multi-select, and menu propagate density into choice rows',
  chromiumOnly(
    'layout-geometry',
    'Density propagation is deterministic and its token recipes have contract coverage.'
  ),
  async ({ page }) => {
    const select = page.locator('#select-lg');
    await select.locator('.trigger').click();
    const selectRow = select.getByRole('option', { name: /Primary/ });
    await expect(selectRow).toHaveClass(/ds-control--lg/);
    await expect(selectRow.locator('.ds-choice-item__label')).toHaveJSProperty(
      'variant',
      'text-body-large'
    );
    await expect(selectRow.locator('.ds-choice-item__subtext')).toHaveJSProperty(
      'variant',
      'text-body-medium'
    );
    await expect(select.locator('.select-search__control')).toHaveClass(/ds-control--lg/);

    await select.locator('.trigger').click();
    const multi = page.locator('#select-multi-lg');
    await multi.locator('.trigger').click();
    await expect(multi.getByRole('option', { name: /Primary/ })).toHaveClass(/ds-control--lg/);
    await expect(multi.locator('ds-checkbox').first()).toHaveJSProperty('size', 'lg');

    await page.locator('#menu-xs').evaluate((element: HTMLDsMenuElement) => {
      element.open = true;
    });
    const menuSection = page.locator('#menu-xs .ds-choice-section').first();
    await expect(menuSection).toHaveClass(/ds-chrome-column/);
    await expect(menuSection).toHaveClass(/ds-chrome-space--sm/);
    await expect
      .poll(() =>
        menuSection.evaluate(element => {
          const style = getComputedStyle(element);
          return { gap: style.gap, padding: style.padding };
        })
      )
      .toEqual({ gap: '4px', padding: '4px' });
    const menuRow = page.locator('#menu-xs .menu-item').first();
    await expect(menuRow).toHaveClass(/ds-control--xs/);
    await expect(menuRow).toHaveCSS('padding-top', '0px');
    await expect(menuRow).toHaveCSS('padding-bottom', '0px');
    await expect(menuRow.locator('.menu-item__label')).toHaveJSProperty('variant', 'text-caption');
    await expect(menuRow.locator('.menu-item__subtext')).toHaveJSProperty(
      'variant',
      'text-caption'
    );

    await page.locator('#menu-tag').evaluate((element: HTMLDsMenuElement) => {
      element.open = true;
    });
    const taggedMenuRow = page.locator('#menu-tag .menu-item');
    const trailingTag = taggedMenuRow.locator('ds-tag');
    await expect(trailingTag).toHaveJSProperty('size', 'sm');
    await expect(trailingTag).toHaveJSProperty('isInset', true);
    await expect(trailingTag).toHaveJSProperty('intent', 'brand');
    await expect(trailingTag).toHaveJSProperty('contrast', 'bold');
    await expect(trailingTag).toHaveJSProperty('rounded', true);
    await expect
      .poll(() =>
        taggedMenuRow.evaluate(row => {
          const rowRect = row.getBoundingClientRect();
          const tagRect = row.querySelector('ds-tag')!.getBoundingClientRect();
          return { rowHeight: rowRect.height, tagWidth: tagRect.width, tagHeight: tagRect.height };
        })
      )
      .toEqual({ rowHeight: 32, tagWidth: 20, tagHeight: 20 });
  }
);

test('checkbox and radio reserve row interaction fills for choice-list presentation', async ({
  page,
}) => {
  const formCheckbox = page.locator('#terms');
  const formRadio = page.locator('#tier');
  const standard = formRadio.getByRole('radio', { name: 'Standard' });
  const premium = formRadio.getByRole('radio', { name: 'Premium' });

  await expect(formCheckbox).not.toHaveClass(/ds-interaction-fill/);
  await expect(standard).not.toHaveClass(/ds-interaction-fill/);
  await formCheckbox.locator('.checkbox__label').click();
  await expect(formCheckbox).toHaveAttribute('aria-checked', 'true');
  await premium.locator('.radio__label').click();
  await expect(premium).toHaveAttribute('aria-checked', 'true');

  await expect(page.locator('#choice-list-checkbox')).toHaveClass(/ds-interaction-fill/);
  await expect(
    page.locator('#choice-list-radio').getByRole('radio', { name: 'First choice' })
  ).toHaveClass(/ds-interaction-fill/);
});

test('checkbox groups use density-aligned labels and option rhythm', async ({ page }) => {
  const group = page.locator('#checkbox-group');
  const labelRow = group.locator('.checkbox-group__label');
  const options = group.locator('.checkbox-group__options > ds-checkbox');
  const first = options.nth(0);
  const second = options.nth(1);
  const described = page.locator('#checkbox-described');

  await expect(group).toHaveRole('group', { name: 'Select preferences' });

  const geometry = await group.evaluate(element => {
    const label = element.querySelector('.checkbox-group__label')!.getBoundingClientRect();
    const rows = Array.from(element.querySelectorAll('.checkbox-group__options > ds-checkbox')).map(
      row => row.getBoundingClientRect()
    );
    const box = element.querySelector('#checkbox-described .box')!.getBoundingClientRect();
    const title = element
      .querySelector('#checkbox-described .checkbox__label')!
      .getBoundingClientRect();
    return {
      labelHeight: label.height,
      firstHeight: rows[0]?.height,
      optionGap: (rows[1]?.top ?? 0) - (rows[0]?.bottom ?? 0),
      describedAlignment: box.top + box.height / 2 - (title.top + title.height / 2),
    };
  });

  expect(geometry.labelHeight).toBe(32);
  expect(geometry.firstHeight).toBe(32);
  expect(geometry.optionGap).toBe(4);
  expect(Math.abs(geometry.describedAlignment)).toBeLessThan(0.5);
  await first.locator('.checkbox__label').click();
  await expect(first).toHaveAttribute('aria-checked', 'false');
  await second.locator('.box').click();
  await expect(second).toHaveAttribute('aria-checked', 'true');
});

test(
  'checkbox sizes center owned filled marks without SVG strokes',
  chromiumOnly('layout-geometry', 'Density-specific mark sizing is static token-backed geometry.'),
  async ({ page }) => {
    const expected = {
      lg: { height: 40, placement: 24, box: 20, mark: 20 },
      md: { height: 32, placement: 20, box: 16, mark: 16 },
      sm: { height: 24, placement: 16, box: 12, mark: 12 },
      xs: { height: 16, placement: 12, box: 8, mark: 8 },
    } as const;

    for (const [size, dimensions] of Object.entries(expected)) {
      const checkbox = page.locator(`#checkbox-${size}`);
      await expect(checkbox.locator('.checkbox__mark')).toHaveCount(1);
      await expect(checkbox.locator('ds-icon')).toHaveCount(0);
      const actual = await checkbox.evaluate(element => {
        const host = element.getBoundingClientRect();
        const placement = element.querySelector('.checkbox__placement')!.getBoundingClientRect();
        const box = element.querySelector('.box')!.getBoundingClientRect();
        const markElement = element.querySelector('.checkbox__mark')!;
        const mark = markElement.getBoundingClientRect();
        return {
          height: Math.round(host.height),
          placement: Math.round(placement.width),
          box: Math.round(box.width),
          mark: Math.round(mark.width),
          fill: getComputedStyle(markElement).fill,
          border: getComputedStyle(element.querySelector('.box')!).boxShadow,
        };
      });

      expect(actual).toMatchObject(dimensions);
      expect(actual.fill).not.toBe('none');
      expect(actual.border).toBe('none');
      await expect(checkbox.locator('.checkbox__mark path')).not.toHaveAttribute(
        'vector-effect',
        /.+/
      );
      await expect(checkbox.locator('.checkbox__mark path')).toHaveAttribute(
        'd',
        'M12.9756 4.65527L7.22559 11.4053C7.11258 11.5379 6.94946 11.6169 6.77539 11.624C6.60111 11.631 6.43095 11.5657 6.30762 11.4424L3.05762 8.19238L3.94238 7.30762L6.71289 10.0781L12.0244 3.84473L12.9756 4.65527Z'
      );
    }
  }
);

test('checkbox supports Enter and Space activation with mixed-state and presentation semantics', async ({
  page,
}) => {
  const required = page.locator('#terms');
  await expect(required).toHaveAttribute('aria-required', 'true');
  await expect(required).toHaveAttribute('aria-invalid', 'true');
  await required.click();
  await expect(required).not.toHaveAttribute('aria-invalid');

  const mixed = page.locator('#checkbox-mixed');
  await expect(mixed).toHaveAttribute('aria-checked', 'mixed');
  await expect(mixed.locator('.checkbox__mark path')).toHaveAttribute(
    'd',
    'M12 7.375V8.625H4V7.375H12Z'
  );

  await mixed.press('Enter');
  await expect(mixed).toHaveAttribute('aria-checked', 'true');
  await expect(mixed.locator('.checkbox__mark path')).toHaveAttribute(
    'd',
    'M12.9756 4.65527L7.22559 11.4053C7.11258 11.5379 6.94946 11.6169 6.77539 11.624C6.60111 11.631 6.43095 11.5657 6.30762 11.4424L3.05762 8.19238L3.94238 7.30762L6.71289 10.0781L12.0244 3.84473L12.9756 4.65527Z'
  );
  await mixed.press('Space');
  await expect(mixed).toHaveAttribute('aria-checked', 'false');
  await expect(mixed.locator('.checkbox__mark')).toHaveCount(0);

  const presentation = page.locator('#checkbox-presentation');
  await expect(presentation).toHaveAttribute('aria-hidden', 'true');
  await expect(presentation).toHaveAttribute('tabindex', '-1');
  await expect(presentation).not.toHaveAttribute('role');
  await expect(presentation.locator('ds-text')).toHaveCount(0);
});

test(
  'radio sizes match checkbox density and use a component-owned selected circle',
  chromiumOnly(
    'layout-geometry',
    'Radio sizing and selected-mark ownership are static component recipes.'
  ),
  async ({ page }) => {
    const expected = {
      lg: { height: 40, placement: 24, circle: 20, dot: 10, stroke: '1.5px' },
      md: { height: 32, placement: 20, circle: 16, dot: 8, stroke: '1.25px' },
      sm: { height: 24, placement: 16, circle: 12, dot: 6, stroke: '1px' },
      xs: { height: 16, placement: 12, circle: 8, dot: 4, stroke: '0.75px' },
    } as const;

    for (const [size, dimensions] of Object.entries(expected)) {
      const radio = page.locator(`#radio-${size}`);
      const actual = await radio.evaluate(element => {
        const selectedElement = element.querySelector<HTMLElement>(
          '[role="radio"][aria-checked="true"]'
        )!;
        const unselectedElement = element.querySelector<HTMLElement>(
          '[role="radio"][aria-checked="false"]'
        )!;
        const placement = selectedElement
          .querySelector('.radio__placement')!
          .getBoundingClientRect();
        const circle = selectedElement.querySelector('.radio__circle')!.getBoundingClientRect();
        const dot = selectedElement.querySelector('.radio__dot')!.getBoundingClientRect();
        const uncheckedCircle = unselectedElement.querySelector('.radio__circle')!;
        return {
          height: Math.round(selectedElement.getBoundingClientRect().height),
          placement: Math.round(placement.width),
          circle: Math.round(circle.width),
          dot: Math.round(dot.width),
          selectedBorder: getComputedStyle(selectedElement.querySelector('.radio__circle')!)
            .boxShadow,
          uncheckedBorder: getComputedStyle(uncheckedCircle).boxShadow,
        };
      });

      expect(actual).toMatchObject({
        height: dimensions.height,
        placement: dimensions.placement,
        circle: dimensions.circle,
        dot: dimensions.dot,
        selectedBorder: 'none',
      });
      expect(actual.uncheckedBorder).toContain(dimensions.stroke);
    }
  }
);

test('radio uses roving focus and arrow-key selection @pr-critical', async ({ page }) => {
  const radio = page.locator('#tier');
  const standard = radio.getByRole('radio', { name: 'Standard' });
  const premium = radio.getByRole('radio', { name: 'Premium' });

  await expect(radio).toHaveAttribute('aria-required', 'true');
  await expect(radio).toHaveAttribute('aria-invalid', 'true');
  await standard.click();
  await expect(radio).not.toHaveAttribute('aria-invalid');
  await expect(standard).toHaveAttribute('aria-checked', 'true');
  await standard.press('ArrowDown');
  await expect(premium).toHaveAttribute('aria-checked', 'true');
  await expect(premium).toBeFocused();
});

test('switch supports readonly, required, unchecked, and external form behavior', async ({
  page,
}) => {
  const readOnly = page.locator('#readonly-switch');
  await expect(readOnly).toHaveAttribute('aria-checked', 'true');
  await expect(readOnly).toHaveAttribute('aria-readonly', 'true');
  await expect(readOnly).toHaveAttribute('data-readonly', '');
  await readOnly.click();
  await readOnly.press('Space');
  await expect(readOnly).toHaveAttribute('aria-checked', 'true');

  const required = page.locator('#required-switch');
  const switchForm = page.locator('#switch-form');
  await expect(required).toHaveAttribute('aria-required', 'true');
  await expect(required).toHaveAttribute('aria-invalid', 'true');
  await expect(required).toHaveAttribute('data-invalid', '');
  await expect
    .poll(() => switchForm.evaluate(form => (form as HTMLFormElement).checkValidity()))
    .toBe(false);
  await required.click();
  await expect(required).toHaveAttribute('data-filled', '');
  await expect(required).toHaveAttribute('data-dirty', '');
  await expect(required).toHaveAttribute('data-valid', '');
  await expect(required).not.toHaveAttribute('aria-invalid');
  await expect
    .poll(() => switchForm.evaluate(form => (form as HTMLFormElement).checkValidity()))
    .toBe(true);

  const presentation = page.locator('#presentation-switch');
  await expect(presentation).toHaveAttribute('aria-hidden', 'true');
  await expect(presentation).toHaveAttribute('tabindex', '-1');
  await expect(presentation).not.toHaveAttribute('role');

  const values = await switchForm.evaluate(form =>
    Object.fromEntries(new FormData(form as HTMLFormElement).entries())
  );
  expect(values).toEqual({
    readonly: 'kept',
    unchecked: 'off',
    required: 'on',
    external: 'yes',
  });

  const labeled = page.getByRole('switch', { name: 'Labeled switch' });
  await page.getByText('Labeled switch', { exact: true }).click();
  await expect(labeled).toHaveAttribute('aria-checked', 'true');
});

test('switch does not animate a controlled value during initial hydration @cross-browser', async ({
  page,
}) => {
  await expect(page.locator('#switch-initial-sync')).toHaveAttribute('aria-checked', 'true');
  const animations = await page.evaluate(
    () =>
      (window as typeof window & { __initialSyncSwitchAnimations?: string[] })
        .__initialSyncSwitchAnimations ?? []
  );

  expect(animations).toEqual([]);
});

test(
  'switch sizes preserve track colors and borders, thumb elevation, insets, and focus',
  chromiumOnly(
    'layout-geometry',
    'Switch density and focus-ring geometry are token-backed recipes.'
  ),
  async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const expected = {
      lg: { width: 40, height: 24, thumb: 16, inset: 4, blockInset: 4, stroke: '1px' },
      md: { width: 32, height: 20, thumb: 12, inset: 4, blockInset: 4, stroke: '1px' },
      sm: { width: 24, height: 16, thumb: 10, inset: 3, blockInset: 3, stroke: '1px' },
      xs: { width: 20, height: 12, thumb: 8, inset: 2, blockInset: 2, stroke: '1px' },
    } as const;

    for (const [size, dimensions] of Object.entries(expected)) {
      const switchControl = page.locator(`#switch-${size}`);
      const off = await switchControl.evaluate(element => {
        const host = element.getBoundingClientRect();
        const thumbElement = element.shadowRoot!.querySelector<HTMLElement>('.thumb')!;
        const thumb = thumbElement.getBoundingClientRect();
        const probe = document.createElement('span');
        probe.style.color = 'var(--color-border-tertiary)';
        element.shadowRoot!.append(probe);
        const borderTertiary = getComputedStyle(probe).color;
        probe.style.color = 'var(--color-background-faint-neutral)';
        const faintNeutralBackground = getComputedStyle(probe).color;
        probe.style.color = 'var(--color-background-bold-brand)';
        const boldBrand = getComputedStyle(probe).color;
        probe.style.color = 'var(--color-background-primary)';
        const primaryBackground = getComputedStyle(probe).color;
        probe.style.boxShadow = 'var(--effect-elevation-elevated-md)';
        const mediumElevation = getComputedStyle(probe).boxShadow;
        probe.remove();
        return {
          width: Math.round(host.width),
          height: Math.round(host.height),
          thumb: Math.round(thumb.width),
          inset: Math.round(thumb.left - host.left),
          blockInset: Math.round(thumb.top - host.top),
          border: getComputedStyle(element).boxShadow,
          trackBackground: getComputedStyle(element).backgroundColor,
          thumbBackground: getComputedStyle(thumbElement).backgroundColor,
          thumbShadow: getComputedStyle(thumbElement).boxShadow,
          borderTertiary,
          faintNeutralBackground,
          boldBrand,
          primaryBackground,
          mediumElevation,
        };
      });

      expect(off).toMatchObject({
        width: dimensions.width,
        height: dimensions.height,
        thumb: dimensions.thumb,
        inset: dimensions.inset,
        blockInset: dimensions.blockInset,
      });
      expect(off.border).toContain('inset');
      expect(off.border).toContain(dimensions.stroke);
      expect(off.border).toContain(off.borderTertiary);
      expect(off.trackBackground).toBe(off.faintNeutralBackground);
      expect(off.thumbBackground).toBe(off.primaryBackground);
      expect(off.thumbShadow).toBe(off.mediumElevation);

      await switchControl.click();
      await expect(switchControl).toHaveAttribute('aria-checked', 'true');
      await expect
        .poll(() =>
          switchControl.evaluate(element => {
            const host = element.getBoundingClientRect();
            const thumb = element.shadowRoot!.querySelector('.thumb')!.getBoundingClientRect();
            return Math.round(host.right - thumb.right);
          })
        )
        .toBe(dimensions.inset);
      const checkedBorders = await switchControl.evaluate(element => ({
        track: getComputedStyle(element).boxShadow,
        trackBackground: getComputedStyle(element).backgroundColor,
        thumbShadow: getComputedStyle(element.shadowRoot!.querySelector('.thumb')!).boxShadow,
        thumbBackground: getComputedStyle(element.shadowRoot!.querySelector('.thumb')!)
          .backgroundColor,
      }));
      expect(checkedBorders.track).toContain('inset');
      expect(checkedBorders.track).toContain(dimensions.stroke);
      expect(checkedBorders.track).toContain(off.borderTertiary);
      expect(checkedBorders.trackBackground).toBe(off.boldBrand);
      expect(checkedBorders.thumbShadow).toBe(off.mediumElevation);
      expect(checkedBorders.thumbBackground).toBe(off.thumbBackground);
    }

    await page.locator('#switch-sm').focus();
    await expect(page.locator('#switch-sm')).toHaveAttribute('data-focused', '');
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#switch-sm')).toHaveAttribute('data-touched', '');
    await page.keyboard.press('Tab');
    const focus = await page.locator('#switch-sm').evaluate(element => {
      const style = getComputedStyle(element);
      return { style: style.outlineStyle, offset: style.outlineOffset };
    });
    expect(focus).toEqual({ style: 'solid', offset: '2px' });
  }
);

test('switch paints its token focus ring from the first frame with token globals loaded @cross-browser', async ({
  page,
}) => {
  type FocusFrame = {
    usesFocusToken: boolean;
    style: string;
    width: string;
    offset: string;
    transition: string;
    outlineTransitions: string[];
  };
  type ObservedSwitch = HTMLElement & { focusFrames: Promise<FocusFrame[]> };

  await page.addStyleTag({ url: '/tokens/globals.css' });
  const control = page.locator('#switch-md');

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    for (const theme of ['light', 'dark']) {
      await page.locator('html').evaluate((element, value) => {
        element.setAttribute('data-theme', value);
      }, theme);
      await page.locator('#switch-lg').focus();
      await control.evaluate(element => {
        const probe = document.createElement('span');
        probe.style.color = getComputedStyle(element).getPropertyValue('--color-interaction-focus');
        document.body.append(probe);
        const expectedColor = getComputedStyle(probe).color;
        probe.remove();

        (element as ObservedSwitch).focusFrames = new Promise(resolve => {
          element.addEventListener(
            'focus',
            async () => {
              const frames: FocusFrame[] = [];
              const sample = () => {
                const style = getComputedStyle(element);
                frames.push({
                  usesFocusToken: style.outlineColor === expectedColor,
                  style: style.outlineStyle,
                  width: style.outlineWidth,
                  offset: style.outlineOffset,
                  transition: style.transitionProperty,
                  outlineTransitions: element
                    .getAnimations()
                    .filter(
                      (animation): animation is CSSTransition => animation instanceof CSSTransition
                    )
                    .map(animation => animation.transitionProperty)
                    .filter(property => property.startsWith('outline')),
                });
              };
              // Check synchronously at focus, then every frame through the global
              // outline transition. Polling only the final color missed the flash.
              sample();
              for (let frame = 0; frame < 12; frame++) {
                await new Promise(requestAnimationFrame);
                sample();
              }
              resolve(frames);
            },
            { once: true }
          );
        });
      });
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
      const frames = await control.evaluate(element => (element as ObservedSwitch).focusFrames);
      for (const frame of frames) {
        expect(frame, `${theme}, ${reducedMotion}`).toEqual({
          usesFocusToken: true,
          style: 'solid',
          width: '2px',
          offset: '2px',
          transition: reducedMotion === 'reduce' ? 'none' : 'background-color, box-shadow',
          outlineTransitions: [],
        });
      }
      await page.keyboard.press('Tab');
      await expect(control).toHaveCSS('outline-style', 'none');
    }
  }
});

test('switch respects explicit shortcut focus suppression with token globals loaded @cross-browser', async ({
  page,
}) => {
  await page.addStyleTag({ url: '/tokens/globals.css' });
  const control = page.locator('#switch-md');
  await control.evaluate(element => element.setAttribute('data-focus-from-shortcut', ''));
  await page.locator('#switch-lg').focus();
  await page.keyboard.press('Tab');
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS('outline-style', 'none');

  await control.evaluate(element => element.removeAttribute('data-focus-from-shortcut'));
  await expect(control).toHaveCSS('outline-style', 'solid');
});

test('switch paints hover and press feedback on the thumb only', async ({ page }) => {
  const switchControl = page.locator('#switch-md');
  const interactionColors = () =>
    switchControl.evaluate(element => ({
      host: getComputedStyle(element, '::after').backgroundColor,
      thumb: getComputedStyle(element.shadowRoot!.querySelector('.thumb')!, '::after')
        .backgroundColor,
    }));

  const rest = await interactionColors();
  await switchControl.hover();
  const hover = await interactionColors();

  expect(hover.host).toBe(rest.host);
  expect(hover.thumb).not.toBe(rest.thumb);

  await page.mouse.down();
  const pressed = await interactionColors();
  await page.mouse.up();

  expect(pressed.host).toBe(rest.host);
  expect(pressed.thumb).not.toBe(hover.thumb);
});

test('slider uses native range semantics with complete labels and dynamic range limits', async ({
  page,
}) => {
  const single = page.locator('#slider-single input[type="range"]');
  await expect(single).toHaveCount(1);
  await expect(single).toHaveAttribute('aria-labelledby', /ds-slider-.*-label/);
  await expect(single).toHaveAttribute('min', '0');
  await expect(single).toHaveAttribute('max', '100');
  await expect(single).toHaveValue('40');

  const range = page.locator('#slider-range input[type="range"]');
  await expect(range).toHaveCount(2);
  await expect(range.nth(0)).toHaveAttribute('aria-label', 'Minimum price');
  await expect(range.nth(1)).toHaveAttribute('aria-label', 'Maximum price');
  await expect(range.nth(0)).toHaveAttribute('max', '70');
  await expect(range.nth(1)).toHaveAttribute('min', '30');
  await expect(range.nth(0)).toHaveValue('20');
  await expect(range.nth(1)).toHaveValue('80');

  const vertical = page.locator('#slider-vertical input[type="range"]');
  await expect(vertical).toHaveAttribute('aria-orientation', 'vertical');

  const externalLabel = page.locator('label[for="slider-external-label"]');
  const externallyLabeledInput = page.locator('#slider-external-label input[type="range"]');
  await expect(externallyLabeledInput).toHaveAttribute('aria-labelledby', /ds-slider-label-/);
  await externalLabel.click();
  await expect(externallyLabeledInput).toBeFocused();
});

test(
  'slider label matches Field while its value keeps the same primary metric without emphasis',
  chromiumOnly('layout-geometry', 'Typography variants are deterministic component composition.'),
  async ({ page }) => {
    const textRecipe = async (selector: string) =>
      page.locator(selector).evaluate(text => {
        const element = text.querySelector<HTMLElement>('.ds-text__element');
        if (!element) throw new Error(`Missing rendered text element for ${selector}`);
        const style = getComputedStyle(element);
        return {
          variant: (text as HTMLElement & { variant?: string }).variant,
          emphasis: (text as HTMLElement & { emphasis?: boolean }).emphasis,
          color: style.color,
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
          fontWeight: style.fontWeight,
          letterSpacing: style.letterSpacing,
        };
      });
    const [fieldLabel, sliderLabel, sliderValue] = await Promise.all([
      textRecipe('#email-field .field__label'),
      textRecipe('#slider-single .slider__label'),
      textRecipe('#slider-single .slider__value'),
    ]);

    expect(sliderLabel).toEqual(fieldLabel);
    expect(sliderValue).toMatchObject({
      variant: sliderLabel.variant,
      emphasis: false,
      color: sliderLabel.color,
      fontSize: sliderLabel.fontSize,
      lineHeight: sliderLabel.lineHeight,
    });
    expect(sliderValue.fontWeight).not.toBe(sliderLabel.fontWeight);
  }
);

test('slider keyboard updates continuously, commits, constrains ranges, and preserves read-only values @pr-critical', async ({
  page,
}) => {
  const single = page.locator('#slider-single input[type="range"]');
  await single.focus();
  await single.press('ArrowRight');
  await expect(single).toHaveValue('41');
  await expect(page.locator('#slider-single')).toHaveJSProperty('value', 41);
  await expect(page.locator('#slider-single')).toHaveAttribute('data-dirty', '');
  await expect(page.locator('#slider-single')).toHaveAttribute('data-focused', '');

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as typeof window & {
              __sliderEvents: { change: number[]; commit: number[] };
            }
          ).__sliderEvents
      )
    )
    .toEqual({ change: [41], commit: [41] });

  const rangeStart = page.locator('#slider-range input[type="range"]').nth(0);
  await rangeStart.focus();
  await rangeStart.press('End');
  await expect(rangeStart).toHaveValue('70');
  await expect(page.locator('#slider-range input[type="range"]').nth(1)).toHaveAttribute(
    'min',
    '80'
  );

  const readOnly = page.locator('#slider-readonly input[type="range"]');
  await readOnly.focus();
  await readOnly.press('End');
  await expect(readOnly).toHaveValue('70');
  await expect(readOnly).toHaveAttribute('aria-readonly', 'true');
});

test('slider pointer press selects the nearest thumb and emits one committed value', async ({
  page,
}) => {
  const slider = page.locator('#slider-single');
  const control = slider.locator('.slider__control');
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  await expect
    .poll(() => slider.evaluate((element: HTMLDsSliderElement) => element.value))
    .toBe(75);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as typeof window & {
              __sliderEvents: { change: number[]; commit: number[] };
            }
          ).__sliderEvents.commit
      )
    )
    .toEqual([75]);

  const range = page.locator('#slider-range');
  await range.locator('.slider__control').scrollIntoViewIfNeeded();
  const rangeBox = await range.locator('.slider__control').boundingBox();
  expect(rangeBox).not.toBeNull();
  if (!rangeBox) return;
  await page.mouse.click(rangeBox.x + rangeBox.width * 0.3, rangeBox.y + rangeBox.height / 2);
  await expect
    .poll(() => range.evaluate((element: HTMLDsSliderElement) => element.value))
    .toEqual([30, 80]);
});

test(
  'slider thumb alignment keeps edge and center rail endpoints geometrically consistent',
  chromiumOnly(
    'layout-geometry',
    'Endpoint alignment is a local geometry contract with explicit tolerance.'
  ),
  async ({ page }) => {
    const horizontal = page.locator('#slider-single');
    const vertical = page.locator('#slider-vertical');

    const horizontalGeometry = async (alignment: 'edge' | 'center', value: number) => {
      await horizontal.evaluate(
        (element: HTMLDsSliderElement, input) => {
          element.thumbAlignment = input.alignment;
          element.value = input.value;
        },
        { alignment, value }
      );
      await expect(horizontal).toHaveClass(new RegExp(`slider--thumb-${alignment}`));
      await expect(horizontal.locator('input[type="range"]')).toHaveValue(String(value));
      return horizontal.evaluate((element: HTMLDsSliderElement) => {
        const control = element
          .querySelector<HTMLElement>('.slider__control')!
          .getBoundingClientRect();
        const rail = element.querySelector<HTMLElement>('.slider__rail')!.getBoundingClientRect();
        const thumb = element.querySelector<HTMLElement>('.slider__thumb')!.getBoundingClientRect();
        const orb = element
          .querySelector<HTMLElement>('.slider__thumb-orb')!
          .getBoundingClientRect();
        const indicator = element
          .querySelector<HTMLElement>('.slider__indicator')!
          .getBoundingClientRect();
        return {
          control: { left: control.left, right: control.right },
          rail: { left: rail.left, right: rail.right },
          thumb: {
            left: thumb.left,
            right: thumb.right,
            center: thumb.left + thumb.width / 2,
            width: thumb.width,
          },
          orb: {
            left: orb.left,
            right: orb.right,
            center: orb.left + orb.width / 2,
          },
          indicator: { left: indicator.left, right: indicator.right },
        };
      });
    };

    const edgeMin = await horizontalGeometry('edge', 0);
    expect(edgeMin.rail.left).toBeCloseTo(edgeMin.control.left, 3);
    expect(edgeMin.rail.right).toBeCloseTo(edgeMin.control.right, 3);
    expect(edgeMin.orb.left).toBeCloseTo(edgeMin.rail.left, 3);
    expect(edgeMin.thumb.left).toBeCloseTo(edgeMin.rail.left - 4, 3);
    expect(edgeMin.indicator.left).toBeCloseTo(edgeMin.control.left, 3);
    expect(edgeMin.indicator.right).toBeCloseTo(edgeMin.orb.center, 3);

    const edgeMax = await horizontalGeometry('edge', 100);
    expect(edgeMax.orb.right).toBeCloseTo(edgeMax.rail.right, 3);
    expect(edgeMax.thumb.right).toBeCloseTo(edgeMax.rail.right + 4, 3);
    expect(edgeMax.indicator.right).toBeCloseTo(edgeMax.orb.center, 3);

    const centerMin = await horizontalGeometry('center', 0);
    expect(centerMin.rail.left).toBeCloseTo(centerMin.control.left + centerMin.thumb.width / 2, 3);
    expect(centerMin.rail.right).toBeCloseTo(
      centerMin.control.right - centerMin.thumb.width / 2,
      3
    );
    expect(centerMin.orb.center).toBeCloseTo(centerMin.rail.left, 3);

    const centerMax = await horizontalGeometry('center', 100);
    expect(centerMax.orb.center).toBeCloseTo(centerMax.rail.right, 3);
    expect(centerMax.thumb.right).toBeCloseTo(centerMax.control.right, 3);

    const verticalGeometry = async (alignment: 'edge' | 'center', value: number) => {
      await vertical.evaluate(
        (element: HTMLDsSliderElement, input) => {
          element.thumbAlignment = input.alignment;
          element.value = input.value;
        },
        { alignment, value }
      );
      await expect(vertical).toHaveClass(new RegExp(`slider--thumb-${alignment}`));
      await expect(vertical.locator('input[type="range"]')).toHaveValue(String(value));
      return vertical.evaluate((element: HTMLDsSliderElement) => {
        const control = element
          .querySelector<HTMLElement>('.slider__control')!
          .getBoundingClientRect();
        const rail = element.querySelector<HTMLElement>('.slider__rail')!.getBoundingClientRect();
        const thumb = element.querySelector<HTMLElement>('.slider__thumb')!.getBoundingClientRect();
        const orb = element
          .querySelector<HTMLElement>('.slider__thumb-orb')!
          .getBoundingClientRect();
        return {
          control: { top: control.top, bottom: control.bottom },
          rail: { top: rail.top, bottom: rail.bottom },
          thumb: {
            top: thumb.top,
            bottom: thumb.bottom,
            center: thumb.top + thumb.height / 2,
            height: thumb.height,
          },
          orb: {
            top: orb.top,
            bottom: orb.bottom,
            center: orb.top + orb.height / 2,
          },
        };
      });
    };

    const verticalEdgeMin = await verticalGeometry('edge', 0);
    expect(verticalEdgeMin.rail.top).toBeCloseTo(verticalEdgeMin.control.top, 3);
    expect(verticalEdgeMin.rail.bottom).toBeCloseTo(verticalEdgeMin.control.bottom, 3);
    expect(verticalEdgeMin.orb.bottom).toBeCloseTo(verticalEdgeMin.rail.bottom, 3);
    expect(verticalEdgeMin.thumb.bottom).toBeCloseTo(verticalEdgeMin.rail.bottom + 4, 3);

    const verticalEdgeMax = await verticalGeometry('edge', 100);
    expect(verticalEdgeMax.orb.top).toBeCloseTo(verticalEdgeMax.rail.top, 3);
    expect(verticalEdgeMax.thumb.top).toBeCloseTo(verticalEdgeMax.rail.top - 4, 3);

    const verticalCenterMax = await verticalGeometry('center', 100);
    expect(verticalCenterMax.rail.top).toBeCloseTo(
      verticalCenterMax.control.top + verticalCenterMax.thumb.height / 2,
      3
    );
    expect(verticalCenterMax.rail.bottom).toBeCloseTo(
      verticalCenterMax.control.bottom - verticalCenterMax.thumb.height / 2,
      3
    );
    expect(verticalCenterMax.orb.center).toBeCloseTo(verticalCenterMax.rail.top, 3);
  }
);

test('slider thumb promotes hover to pressed while the pointer is held', async ({ page }) => {
  const slider = page.locator('#slider-single');
  const thumb = slider.locator('.slider__thumb--active');
  const wash = thumb.locator('.slider__thumb-wash');
  await thumb.scrollIntoViewIfNeeded();

  const colors = await slider.evaluate(element => {
    const probe = document.createElement('span');
    element.append(probe);
    probe.style.backgroundColor = 'var(--color-interaction-hover)';
    const hover = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = 'var(--color-interaction-pressed)';
    const pressed = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { hover, pressed };
  });

  const box = await thumb.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(wash).toHaveCSS('background-color', colors.hover);

  await page.mouse.down();
  await expect(slider).toHaveAttribute('data-dragging', '');
  await expect(wash).toHaveCSS('background-color', colors.pressed);

  await page.mouse.up();
  await expect(slider).not.toHaveAttribute('data-dragging');
});

test('slider drag paint stays locked to the pointer without positional easing', async ({
  page,
}) => {
  const slider = page.locator('#slider-single');
  const control = slider.locator('.slider__control');
  const thumb = slider.locator('.slider__thumb');
  const orb = slider.locator('.slider__thumb-orb');
  await control.scrollIntoViewIfNeeded();

  const motion = await slider.evaluate(element => ({
    indicatorDuration: getComputedStyle(element.querySelector('.slider__indicator')!)
      .transitionDuration,
    thumbDuration: getComputedStyle(element.querySelector('.slider__thumb')!).transitionDuration,
  }));
  expect(motion).toEqual({ indicatorDuration: '0s', thumbDuration: '0s' });

  const controlBox = await control.boundingBox();
  const thumbBox = await thumb.boundingBox();
  const orbBox = await orb.boundingBox();
  expect(controlBox).not.toBeNull();
  expect(thumbBox).not.toBeNull();
  expect(orbBox).not.toBeNull();
  if (!controlBox || !thumbBox || !orbBox) return;

  const targetPercentage = 0.82;
  const targetX =
    controlBox.x + orbBox.width / 2 + (controlBox.width - orbBox.width) * targetPercentage;
  const targetY = controlBox.y + controlBox.height / 2;
  await page.mouse.move(thumbBox.x + thumbBox.width / 2, thumbBox.y + thumbBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetX, targetY);

  await expect
    .poll(async () => {
      const box = await thumb.boundingBox();
      return box ? Math.abs(box.x + box.width / 2 - targetX) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(1);
  await page.mouse.up();
  await expect
    .poll(() => slider.evaluate((element: HTMLDsSliderElement) => element.value))
    .toBe(82);
});

test(
  'slider sizes align with the control density system',
  chromiumOnly(
    'layout-geometry',
    'Slider density values are token-backed and protected by shared density contracts.'
  ),
  async ({ page }) => {
    const expected = {
      md: { control: 32, thumb: 16, track: 8, trackStroke: '1px' },
      sm: { control: 24, thumb: 14, track: 6, trackStroke: '1px' },
      xs: { control: 16, thumb: 12, track: 4, trackStroke: '1px' },
    } as const;

    for (const [size, dimensions] of Object.entries(expected)) {
      const actual = await page.locator(`#slider-${size}`).evaluate(element => {
        const control = element.querySelector<HTMLElement>('.slider__control')!;
        const thumb = element.querySelector<HTMLElement>('.slider__thumb')!;
        const rail = element.querySelector<HTMLElement>('.slider__rail')!;
        const visual = element.querySelector<HTMLElement>('.slider__thumb-visual')!;
        const orb = element.querySelector<HTMLElement>('.slider__thumb-orb')!;
        const visualBounds = visual.getBoundingClientRect();
        const orbBounds = orb.getBoundingClientRect();
        const probe = document.createElement('span');
        probe.style.color = 'var(--color-border-tertiary)';
        element.append(probe);
        const trackColor = getComputedStyle(probe).color;
        probe.style.color = 'var(--color-background-faint-neutral)';
        const trackBackgroundColor = getComputedStyle(probe).color;
        probe.style.borderRadius = 'var(--dimension-radius-half)';
        const trackRadiusToken = getComputedStyle(probe).borderRadius;
        probe.style.color = 'var(--color-background-bold-brand)';
        const boldBrand = getComputedStyle(probe).color;
        probe.style.backgroundColor = 'var(--color-background-transparent)';
        const transparentBackground = getComputedStyle(probe).backgroundColor;
        probe.style.boxShadow = 'var(--effect-elevation-elevated-md)';
        const thumbElevation = getComputedStyle(probe).boxShadow;
        probe.remove();
        return {
          control: Math.round(control.getBoundingClientRect().height),
          thumb: Math.round(thumb.getBoundingClientRect().width),
          thumbHeight: Math.round(thumb.getBoundingClientRect().height),
          track: Math.round(rail.getBoundingClientRect().height),
          orb: Math.round(orbBounds.width),
          orbHeight: Math.round(orbBounds.height),
          outer: Math.round(visualBounds.width),
          outerHeight: Math.round(visualBounds.height),
          orbInsetInline: Math.round(orbBounds.left - visualBounds.left),
          orbInsetBlock: Math.round(orbBounds.top - visualBounds.top),
          trackBackground: getComputedStyle(rail).backgroundColor,
          trackBorder: getComputedStyle(rail).boxShadow,
          trackRadius: getComputedStyle(rail).borderRadius,
          outerBackground: getComputedStyle(visual).backgroundColor,
          outerBlur: getComputedStyle(visual).backdropFilter,
          outerShadow: getComputedStyle(visual).boxShadow,
          outerRadius: getComputedStyle(visual).borderRadius,
          orbBackground: getComputedStyle(orb).backgroundColor,
          orbBorder: getComputedStyle(orb).boxShadow,
          orbRadius: getComputedStyle(orb).borderRadius,
          trackColor,
          trackBackgroundColor,
          trackRadiusToken,
          boldBrand,
          transparentBackground,
          blurToken: getComputedStyle(element).getPropertyValue('--effect-blur-sm').trim(),
          thumbElevation,
        };
      });

      expect(actual).toMatchObject({
        control: dimensions.control,
        thumb: dimensions.thumb,
        thumbHeight: dimensions.thumb,
        track: dimensions.track,
        orb: dimensions.track,
        orbHeight: dimensions.track,
        outer: dimensions.thumb,
        outerHeight: dimensions.thumb,
        orbInsetInline: 4,
        orbInsetBlock: 4,
      });
      expect(actual.trackBackground).toBe(actual.trackBackgroundColor);
      expect(actual.trackRadius).toBe(actual.trackRadiusToken);
      expect(actual.trackBorder).toContain('inset');
      expect(actual.trackBorder).toContain(dimensions.trackStroke);
      expect(actual.trackBorder).toContain(actual.trackColor);
      expect(actual.outerBackground).toBe(actual.transparentBackground);
      expect(actual.outerBlur).toBe(`blur(${actual.blurToken})`);
      expect(actual.outerShadow).toBe(actual.thumbElevation);
      expect(actual.outerRadius).toBe(actual.trackRadiusToken);
      expect(actual.orbBackground).toBe(actual.boldBrand);
      expect(actual.orbBorder).toContain('inset');
      expect(actual.orbBorder).toContain(dimensions.trackStroke);
      expect(actual.orbBorder).toContain(actual.trackColor);
      expect(actual.orbRadius).toBe(actual.trackRadiusToken);
    }
  }
);

test('slider submits single and repeated range values, associates externally, and resets', async ({
  page,
}) => {
  const form = page.locator('#slider-form');
  const values = () =>
    form.evaluate(formElement => {
      const data = new FormData(formElement as HTMLFormElement);
      return {
        volume: data.getAll('volume'),
        price: data.getAll('price'),
        locked: data.getAll('locked'),
        external: data.getAll('external-slider'),
      };
    });

  await expect.poll(values).toEqual({
    volume: ['40'],
    price: ['20', '80'],
    locked: ['70'],
    external: ['25'],
  });

  const input = page.locator('#slider-single input[type="range"]');
  await input.focus();
  await input.press('End');
  await expect(input).toHaveValue('100');
  await page.locator('#slider-reset').click();
  await expect(input).toHaveValue('40');
  await expect(page.locator('#slider-single')).not.toHaveAttribute('data-dirty');
});

test(
  'has no serious or critical accessibility violations',
  chromiumOnly(
    'accessibility',
    'Storybook owns the component state matrix; this fixture retains one integrated Chromium Axe check.'
  ),
  async ({ page }) => {
    const results = await new AxeBuilder({ page }).analyze();
    const highImpact = results.violations.filter(
      violation => violation.impact === 'serious' || violation.impact === 'critical'
    );
    expect(highImpact).toEqual([]);
  }
);
