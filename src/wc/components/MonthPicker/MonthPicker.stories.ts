import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import '../../../../dist/components/ds-month-picker.js';
import '../../../../dist/components/ds-field.js';
import '../../../../dist/components/ds-button-unfilled.js';
import '../../../../dist/components/ds-popover.js';
import { monthLabels } from './month-model';

export default {
  title: 'Form/MonthPicker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: [
          'Choose a Gregorian month or an inclusive span of months. Labels follow the supplied locale. Values have no day or time zone.',
          'Use `YYYY-MM` for one month and `range:YYYY-MM/YYYY-MM` for a range. The first activation sets `range:YYYY-MM/`. Pick the same month again for a one-month range. The picker updates value and emits dsChange on user changes. Applications can replace value to override the selection or resume a partial range.',
          'Reversed endpoints display and submit in chronological order. External input stays as supplied. Malformed, incomplete and out-of-bounds values block validation and are omitted from form data. Malformed bounds are ignored. Minimum and maximum are inclusive.',
          'Clear sets an empty string. Required selections cannot be cleared once complete. Form reset restores the original value without emitting a change.',
          'Arrow keys move by month or row. Home and End move within a row. Page Up and Page Down move by year. Enter or Space selects the focused month.',
        ].join('\n\n'),
      },
    },
  },
  argTypes: {
    selectionMode: { control: 'select', options: ['single', 'range'] },
    locale: { control: 'text' },
    value: { control: 'text' },
    min: { control: 'text' },
    max: { control: 'text' },
    disabled: { control: 'boolean' },
    readOnly: { control: 'boolean' },
    required: { control: 'boolean' },
  },
} satisfies Meta;
type Story = StoryObj;

export const Playground: Story = {
  args: {
    selectionMode: 'single',
    value: '2026-09',
    locale: 'en-US',
    disabled: false,
    readOnly: false,
    required: false,
  },
  render: args =>
    html`<ds-month-picker
      aria-label="Reporting period"
      .selectionMode=${args['selectionMode']}
      .value=${args['value']}
      .locale=${args['locale']}
      min=${ifDefined(args['min'])}
      max=${ifDefined(args['max'])}
      .readOnly=${args['readOnly']}
      .disabled=${args['disabled']}
      .required=${args['required']}
    ></ds-month-picker>`,
};

export const ReportingRange: Story = {
  render: () =>
    html`<ds-field
      label="Reporting period"
      description="Choose the first and last months to include."
    >
      <ds-month-picker
        selection-mode="range"
        value="range:2026-04/2026-09"
        min="2026-02"
        max="2027-06"
      ></ds-month-picker>
    </ds-field>`,
};

export const CrossYear: Story = {
  render: () =>
    html`<ds-month-picker
      aria-label="Billing period"
      selection-mode="range"
      value="range:2026-11/2027-02"
      min="2026-09"
      max="2027-03"
    ></ds-month-picker>`,
};

export const NarrowLocalized: Story = {
  render: () =>
    html`<div style="max-width:calc(var(--dimension-size-800) * 3.5)">
      <ds-month-picker
        aria-label="Mois de facturation"
        locale="fr-FR"
        value="2026-08"
      ></ds-month-picker>
    </div>`,
};

export const RequiredRange: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Check the form before and after choosing the second month. Reset restores the initial unfinished selection.',
      },
    },
  },
  render: () =>
    html`<form>
      <ds-field label="Invoice period">
        <ds-month-picker
          name="period"
          selection-mode="range"
          required
          value="range:2026-11/"
        ></ds-month-picker>
      </ds-field>
      <ds-button-unfilled
        label="Check period"
        has-border
        @dsClick=${(e: Event) => (e.currentTarget as HTMLElement).closest('form')!.checkValidity()}
      ></ds-button-unfilled>
      <ds-button-unfilled
        label="Reset"
        @dsClick=${(e: Event) => (e.currentTarget as HTMLElement).closest('form')!.reset()}
      ></ds-button-unfilled>
    </form>`,
};

export const ReadOnly: Story = {
  render: () =>
    html`<ds-month-picker
      aria-label="Closed reporting period"
      read-only
      selection-mode="range"
      value="range:2026-05/2026-08"
    ></ds-month-picker>`,
};

export const Disabled: Story = {
  render: () =>
    html`<ds-month-picker
      aria-label="Unavailable period"
      disabled
      value="2026-03"
    ></ds-month-picker>`,
};

export const Anchored: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Popover owns positioning and dismissal. With auto-focus, the picker initially focuses the selected month. If you move with the arrow keys and press Escape, the selection stays unchanged. Reopening focuses the last month visited. Return focus to the trigger after committing.',
      },
    },
  },
  render: () => {
    const labels = monthLabels('en-US');
    function toggle(event: Event) {
      const trigger = event.currentTarget as HTMLDsButtonUnfilledElement;
      const popup = trigger.nextElementSibling as HTMLDsPopoverElement;
      popup.anchor = trigger;
      popup.open = !popup.open;
      trigger.expanded = trigger.surfaceOpen = popup.open;
    }
    function close(event: Event) {
      const trigger = (event.currentTarget as HTMLDsPopoverElement)
        .previousElementSibling as HTMLDsButtonUnfilledElement;
      trigger.expanded = trigger.surfaceOpen = false;
      return trigger;
    }
    function select(event: CustomEvent<string>) {
      const trigger = close(event);
      trigger.label = event.detail ? labels.full(event.detail) : 'Choose month';
      (event.currentTarget as HTMLDsPopoverElement).open = false;
      void trigger.setFocus();
    }
    return html`<div style="min-height:calc(var(--dimension-size-800) * 7)">
      <ds-button-unfilled
        label="September 2026"
        has-border
        haspopup="dialog"
        @dsClick=${toggle}
      ></ds-button-unfilled>
      <ds-popover
        popover-label="Report month"
        popover-width="xs"
        @dsClose=${close}
        @dsChange=${select}
      >
        <ds-month-picker auto-focus value="2026-09"></ds-month-picker>
      </ds-popover>
    </div>`;
  },
};
