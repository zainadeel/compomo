import {
  AttachInternals,
  Component,
  Element,
  Event,
  EventEmitter,
  h,
  Listen,
  Method,
  Prop,
  State,
  Watch,
} from '@stencil/core';
import { DEFAULT_REQUIRED_MESSAGE, restoreStringFormState, setFormControlValue } from '../../utils';
import { calendarMonth, calendarToday, shiftCalendarMonth } from '../Calendar/calendar-grid';
import {
  clampMonth,
  columns,
  monthBounds,
  monthLabels,
  monthRange,
  monthSelection,
  monthTarget,
  type MonthSelection,
  type MonthSelectionMode,
} from './month-model';

let nextId = 0;

@Component({
  tag: 'ds-month-picker',
  styleUrl: 'MonthPicker.css',
  scoped: true,
  formAssociated: true,
})
export class MonthPicker {
  @Element() el!: HTMLElement;
  @AttachInternals() internals!: ElementInternals;

  /** Single YYYY-MM or inclusive range:YYYY-MM/YYYY-MM. A trailing slash marks a pending end. Empty clears the selection. */
  @Prop({ mutable: true }) value = '';
  @Prop() selectionMode: MonthSelectionMode = 'single';
  /** BCP 47 locale for Gregorian month labels. */
  @Prop() locale = 'en-US';
  /** Earliest enabled month, inclusive (YYYY-MM). */
  @Prop() min?: string;
  /** Latest enabled month, inclusive (YYYY-MM). */
  @Prop() max?: string;
  @Prop({ reflect: true }) name?: string;
  @Prop({ reflect: true }) form?: string;
  @Prop({ reflect: true }) disabled = false;
  @Prop({ reflect: true }) readOnly = false;
  @Prop({ reflect: true }) required = false;
  @Prop() requiredMessage = DEFAULT_REQUIRED_MESSAGE;
  @Prop() isInactive = false;
  /** Mark the current grid stop for initial focus in an owning Popover. */
  @Prop() autoFocus = false;
  @Prop({ attribute: 'aria-label' }) ariaLabel: string | null = null;
  @Prop({ attribute: 'aria-labelledby' }) ariaLabelledby?: string;
  @Prop({ attribute: 'aria-describedby' }) ariaDescribedby?: string;
  @Prop() error = false;
  /** Updated string, including an incomplete range after its first activation. */
  @Event() dsChange!: EventEmitter<string>;

  @State() private cursor = '';
  @State() private preview = '';
  @State() private formDisabled = false;
  @State() private checked = false;

  private readonly generatedId = 'ds-month-picker-' + ++nextId;
  private initialValue = '';
  private labels!: ReturnType<typeof monthLabels>;
  private moveFocus = false;
  private get inactive() {
    return this.disabled || this.formDisabled || this.isInactive;
  }
  private get bounds() {
    return monthBounds(this.min, this.max);
  }
  private get selection() {
    return monthSelection(this.value, this.selectionMode, this.bounds, this.required);
  }
  private get locked() {
    return this.inactive || this.readOnly;
  }
  private get current() {
    return calendarMonth(calendarToday());
  }

  componentWillLoad() {
    this.initialValue = this.value;
    this.refreshLabels();
    this.syncSelection();
  }

  @Watch('locale')
  refreshLabels() {
    this.labels = monthLabels(this.locale);
  }

  @Watch('min')
  @Watch('max')
  @Watch('selectionMode')
  @Watch('value')
  syncSelection() {
    this.preview = '';
    if (this.el.querySelector('[role="gridcell"]:focus')) this.moveFocus = true;
    this.cursor = clampMonth(this.selection.start || this.current, this.bounds);
    this.syncForm();
  }

  @Watch('disabled')
  @Watch('isInactive')
  @Watch('readOnly')
  @Watch('required')
  @Watch('requiredMessage')
  syncForm() {
    if (this.locked) this.preview = '';
    const { submission, error } = this.selection;
    setFormControlValue(this.internals, submission, { inactive: this.inactive, state: this.value });
    this.validate(error);
  }

  private validate(error: MonthSelection['error']) {
    if (this.locked || !error) {
      this.internals.setValidity({});
      return;
    }
    const messages = {
      badInput: 'Enter a valid month or month range.',
      rangeUnderflow: 'Choose a month on or after the minimum.',
      rangeOverflow: 'Choose a month on or before the maximum.',
      valueMissing: this.requiredMessage || DEFAULT_REQUIRED_MESSAGE,
      customError: 'Choose an end month.',
    };
    this.internals.setValidity({ [error]: true }, messages[error], this.gridStop);
  }

  @Listen('invalid')
  onInvalid() {
    this.checked = true;
  }

  formDisabledCallback(disabled: boolean) {
    this.formDisabled = disabled;
    this.syncForm();
  }
  formResetCallback() {
    this.restore(this.initialValue);
  }
  formStateRestoreCallback(state: string | File | FormData | null) {
    this.restore(restoreStringFormState(state));
  }
  private restore(value: string) {
    this.checked = false;
    if (this.value === value) this.syncSelection();
    else this.value = value;
  }

  private get gridStop() {
    return this.el.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]') ?? undefined;
  }

  /** Focus the current enabled grid month. */
  @Method()
  async setFocus() {
    this.gridStop?.focus();
  }

  componentDidRender() {
    // The validation anchor needs a rendered grid stop, including on first load.
    if (!this.internals.validity.valid) this.validate(this.selection.error);
    if (this.moveFocus) {
      this.moveFocus = false;
      void this.setFocus();
    }
  }

  private commit(value: string, month?: string) {
    if (this.locked) return;
    this.value = value;
    if (month) this.cursor = month;
    this.dsChange.emit(value);
  }

  private choose(month: string) {
    if (this.locked || !this.available(month)) return;
    const { start, end } = this.selection;
    const value =
      this.selectionMode === 'single'
        ? month
        : start && !end
          ? monthRange(start, month)
          : monthRange(month);
    this.commit(value, month);
  }

  private available(month: string) {
    const { min, max } = this.bounds;
    return !this.inactive && month >= min && month <= max;
  }

  private point(month: string) {
    const { start, end } = this.selection;
    this.preview = !this.locked && start && !end && this.available(month) ? month : '';
  }

  private keyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing)
      return;
    // Consecutive keystrokes can precede the next Stencil render. Activate
    // the logical cursor even when DOM focus is still on the previous month.
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) this.choose(this.cursor);
      return;
    }
    const target = monthTarget(this.cursor, event.key, this.bounds);
    if (!target) return;
    event.preventDefault();
    if (target === this.cursor || !this.available(target)) return;
    this.moveFocus = true;
    this.cursor = target;
    this.point(target);
  }

  private nav(step: -1 | 1) {
    const next = shiftCalendarMonth(this.cursor, step * 12);
    const target = next && clampMonth(next, this.bounds);
    const disabled =
      !target || !this.available(target) || target.slice(0, 4) === this.cursor.slice(0, 4);
    return (
      <ds-button-unfilled
        variant="icon"
        size="md"
        hasBorder={false}
        icon={step === -1 ? 'ChevronLeft' : 'ChevronRight'}
        ariaLabel={step === -1 ? 'Previous year' : 'Next year'}
        isInactive={disabled}
        onDsClick={() => {
          if (disabled) return;
          this.preview = '';
          this.cursor = target;
          this.moveFocus = true;
        }}
      />
    );
  }

  render() {
    const year = this.cursor.slice(0, 4);
    const { start, end, error } = this.selection;
    const range = this.selectionMode === 'range';
    const pending = start && !end;
    const invalid = this.checked && !this.locked && !!error;
    const summary = start
      ? this.labels.summary(start) +
        (pending ? ' – …' : end && end !== start ? ' – ' + this.labels.summary(end) : '')
      : range
        ? 'Choose a range'
        : 'Choose a month';
    const today = this.current;
    const [from, to] = start && this.preview ? [start, this.preview].sort() : [];
    const months = Array.from(
      { length: 12 },
      (_, i) => year + '-' + String(i + 1).padStart(2, '0')
    );
    const messageId = this.generatedId + '-message';
    const described = [this.ariaDescribedby, invalid || pending ? messageId : '']
      .filter(Boolean)
      .join(' ');
    return (
      <div class="picker">
        <div class="heading">
          {this.nav(-1)}
          <ds-text
            as="span"
            variant="text-body-medium"
            emphasis
            aria-live="polite"
            id={this.generatedId + '-year'}
          >
            {year}
          </ds-text>
          {this.nav(1)}
        </div>
        <div
          role="grid"
          class="months"
          aria-label={(this.ariaLabel || (range ? 'Month range' : 'Month')) + ', ' + year}
          aria-labelledby={
            this.ariaLabelledby ? this.ariaLabelledby + ' ' + this.generatedId + '-year' : undefined
          }
          aria-describedby={described || undefined}
          aria-invalid={invalid || this.error ? 'true' : undefined}
          aria-disabled={this.inactive ? 'true' : undefined}
          aria-readonly={this.readOnly ? 'true' : undefined}
          aria-multiselectable={range ? 'true' : undefined}
          onMouseLeave={() => (this.preview = '')}
          onFocusout={() => (this.preview = '')}
        >
          {Array.from({ length: 12 / columns }, (_, i) => (
            <div role="row" class="row">
              {months.slice(i * columns, (i + 1) * columns).map(month => {
                const enabled = this.available(month);
                const selected = !!start && month >= start && month <= (end || start);
                const edge = selected && (month === start || month === end);
                // Matches Calendar: brand fills mark only selected months that are available.
                const inactiveSelection = selected && !enabled;
                const preview = !!from && month >= from && month <= to && !selected;
                const tabStop = enabled && this.cursor === month;
                return (
                  <button
                    type="button"
                    role="gridcell"
                    data-month={month}
                    class={{
                      month: true,
                      'ds-interaction-fill': true,
                      'ds-focus-ring': true,
                      'ds-interaction-fill--on-bold': edge && enabled,
                      edge,
                      inside: selected && !edge,
                      'inactive-selection': inactiveSelection,
                      preview,
                    }}
                    aria-label={this.labels.full(month)}
                    aria-selected={selected ? 'true' : 'false'}
                    aria-current={month === today ? 'date' : undefined}
                    disabled={!enabled}
                    tabIndex={tabStop ? 0 : -1}
                    autoFocus={this.autoFocus && tabStop}
                    onFocus={() => {
                      this.cursor = month;
                      this.point(month);
                    }}
                    onMouseEnter={() => this.point(month)}
                    onKeyDown={event => this.keyDown(event)}
                    onClick={() => this.choose(month)}
                  >
                    <ds-text
                      as="span"
                      variant="text-body-medium"
                      class="ds-interaction-fill__content"
                      color={!enabled ? 'tertiary' : edge ? 'on-bold' : 'primary'}
                      emphasis={month === today}
                    >
                      {this.labels.short(month)}
                    </ds-text>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div class="footer">
          <ds-text
            as="span"
            variant="text-body-small"
            color="secondary"
            role="status"
            aria-atomic="true"
          >
            {summary}
          </ds-text>
          <ds-button-unfilled
            label="Clear"
            size="sm"
            hasBorder={false}
            isInactive={this.locked || !this.value || (this.required && !!end)}
            onDsClick={() => {
              this.moveFocus = true;
              this.commit('');
            }}
          />
        </div>
        {(invalid || pending) && (
          <ds-text
            id={messageId}
            variant="text-body-small"
            color={invalid ? 'negative' : 'secondary'}
          >
            {invalid ? this.internals.validationMessage : 'Choose an end month.'}
          </ds-text>
        )}
      </div>
    );
  }
}
