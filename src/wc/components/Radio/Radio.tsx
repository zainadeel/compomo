import {
  AttachInternals,
  Component,
  Prop,
  State,
  Event,
  EventEmitter,
  Element,
  Listen,
  Method,
  Watch,
  h,
  Host,
} from '@stencil/core';
import {
  CONTROL_SUPPORTING_TEXT_VARIANT,
  CONTROL_TEXT_VARIANT,
  DEFAULT_REQUIRED_MESSAGE,
  restoreStringFormState,
  setFormControlValue,
  setRequiredValidity,
} from '../../utils';

export interface RadioOption {
  label: string;
  value: string;
  description?: string;
  isInactive?: boolean;
}

export type RadioSize = 'lg' | 'md' | 'sm' | 'xs';

let radioIdCounter = 0;

@Component({
  tag: 'ds-radio',
  styleUrl: 'Radio.css',
  scoped: true,
  formAssociated: true,
})
export class Radio {
  @Element() el!: HTMLElement;
  @AttachInternals() internals!: ElementInternals;

  private readonly instanceId = ++radioIdCounter;

  /** Visible choices in this one-of-many set. */
  @Prop() options: RadioOption[] = [];
  /** Optional visible group label rendered above the options. */
  @Prop() groupLabel: string = '';
  /** Selected option value. */
  @Prop({ mutable: true }) value: string = '';
  /** Visual and placement density for every option. */
  @Prop() size: RadioSize = 'md';
  /** Native form field name. */
  @Prop({ reflect: true }) name: string | undefined;
  /** Associates the radio set with a form by id when rendered outside that form. */
  @Prop({ reflect: true }) form: string | undefined;
  /** Native disabled state for the complete set. */
  @Prop({ reflect: true }) disabled: boolean = false;
  /** Require one option to be selected for form validity. */
  @Prop({ reflect: true }) required: boolean = false;
  /** Validation message used when a required set has no selection. */
  @Prop() requiredMessage: string = DEFAULT_REQUIRED_MESSAGE;
  /** Layout direction for the option set. */
  @Prop() direction: 'vertical' | 'horizontal' = 'vertical';
  /** Design-system inactive state for the complete set. */
  @Prop() isInactive: boolean = false;
  /** Preserve each option while replacing its circle and copy with loading atoms. */
  @Prop() isLoading: boolean = false;
  /** Show full-row hover and pressed feedback for choice-list presentations. */
  @Prop() hasInteractionFill: boolean = false;
  /** Accessible name when visible group labeling is unavailable. */
  @Prop({ attribute: 'aria-label' }) ariaLabel: string | null = null;
  /** Id reference for a visible group label. */
  @Prop({ attribute: 'aria-labelledby' }) ariaLabelledby: string | undefined;

  /** Emitted after user selection with the selected option value. */
  @Event() dsChange!: EventEmitter<string>;

  private initialValue = '';
  @State() private formDisabled = false;

  private get hasGroupLabel(): boolean {
    return Boolean(this.groupLabel.trim());
  }

  private get hasSelection(): boolean {
    return this.options.some(option => option.value === this.value && !option.isInactive);
  }

  /** Settings rows own a separate heading; never mount the form group label there. */
  private get showGroupLabel(): boolean {
    return this.hasGroupLabel && !this.el.closest('ds-setting-row-radio');
  }

  componentWillLoad() {
    this.initialValue = this.value;
    this.syncFormValue();
  }

  @Watch('value')
  @Watch('options')
  @Watch('disabled')
  @Watch('isInactive')
  @Watch('required')
  @Watch('requiredMessage')
  syncFormValue() {
    const inactive = this.isInactive || this.disabled || this.formDisabled;
    setFormControlValue(this.internals, this.hasSelection ? this.value : '', {
      inactive,
      state: this.value,
    });
    const missing = this.required && !inactive && !this.hasSelection;
    this.syncValidity(missing);
  }

  componentDidRender() {
    // Refresh the anchor after Stencil mounts or replaces the control.
    if (this.internals.validity.valueMissing) this.syncValidity(true);
  }

  private syncValidity(missing: boolean) {
    const anchor = missing
      ? this.el.querySelector<HTMLElement>('[data-radio-item][tabindex="0"]')
      : null;
    setRequiredValidity(this.internals, missing, this.requiredMessage, anchor);
  }

  formDisabledCallback(disabled: boolean) {
    this.formDisabled = disabled;
    this.syncFormValue();
  }

  formResetCallback() {
    this.value = this.initialValue;
  }

  formStateRestoreCallback(state: string | File | FormData | null) {
    this.value = restoreStringFormState(state);
  }

  /** Focus the selected option, or the first active option when nothing is selected. */
  @Method()
  async setFocus() {
    this.activeItems.find(item => item.tabIndex === 0)?.focus();
  }

  private get activeItems(): HTMLElement[] {
    return Array.from(
      this.el.querySelectorAll<HTMLElement>('[data-radio-item]:not([data-inactive])')
    );
  }

  @Listen('keydown')
  handleKeyDown(e: KeyboardEvent) {
    if (this.isLoading) return;
    const items = this.activeItems;
    if (!items.length) return;

    const idx = items.findIndex(item => item === e.target);
    if (idx < 0) return;
    let next = -1;

    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        e.preventDefault();
        next = (idx + 1) % items.length;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        e.preventDefault();
        next = (idx - 1 + items.length) % items.length;
        break;
      case 'Home':
        e.preventDefault();
        next = 0;
        break;
      case 'End':
        e.preventDefault();
        next = items.length - 1;
        break;
    }

    if (next >= 0) {
      items[next].focus();
      const nextValue = items[next].dataset['value'];
      if (nextValue !== undefined && nextValue !== this.value) {
        this.value = nextValue;
        this.dsChange.emit(nextValue);
      }
    }
  }

  private selectItem(optValue: string) {
    if (this.isLoading || this.isInactive || this.disabled || this.formDisabled) return;
    if (optValue !== this.value) {
      this.value = optValue;
      this.dsChange.emit(optValue);
    }
  }

  private renderOptions(inactive: boolean, focusableIdx: number) {
    return this.options.map((option, index) => {
      const isItemInactive = inactive || !!option.isInactive;
      const isChecked = option.value === this.value;
      const tabIdx = isItemInactive ? -1 : index === focusableIdx ? 0 : -1;
      const labelId = `ds-radio-${this.instanceId}-label-${index}`;
      const descriptionId = `ds-radio-${this.instanceId}-description-${index}`;

      return (
        <div
          key={option.value}
          role="radio"
          aria-checked={String(isChecked)}
          aria-disabled={isItemInactive ? 'true' : undefined}
          aria-labelledby={labelId}
          aria-describedby={option.description ? descriptionId : undefined}
          tabIndex={this.isLoading ? -1 : tabIdx}
          aria-hidden={this.isLoading ? 'true' : undefined}
          inert={this.isLoading}
          data-radio-item
          data-value={option.value}
          data-inactive={isItemInactive || undefined}
          class={{
            radio__item: true,
            'radio__item--described': Boolean(option.description),
            [`ds-control--${this.size}`]: true,
            'ds-control-inactive': isItemInactive,
            'ds-focus-ring-inset': !isItemInactive,
            'ds-interaction-fill': !isItemInactive && this.hasInteractionFill,
          }}
          onClick={() => !isItemInactive && this.selectItem(option.value)}
          onKeyDown={(e: KeyboardEvent) => {
            if ((e.key === ' ' || e.key === 'Enter') && !isItemInactive) {
              e.preventDefault();
              this.selectItem(option.value);
            }
          }}
        >
          <span class="radio__placement ds-interaction-fill__content" aria-hidden="true">
            <ds-skeleton preserveLayout isLoading={this.isLoading} variant="control" rounded>
              <span class={{ radio__circle: true, 'radio__circle--checked': isChecked }}>
                {isChecked && <span class="radio__dot" />}
              </span>
            </ds-skeleton>
          </span>
          <span class="radio__copy ds-interaction-fill__content">
            <ds-skeleton
              preserveLayout
              isLoading={this.isLoading}
              textVariant={CONTROL_TEXT_VARIANT[this.size]}
            >
              <ds-text
                class="radio__label"
                as="span"
                variant={CONTROL_TEXT_VARIANT[this.size]}
                textId={labelId}
              >
                {option.label}
              </ds-text>
            </ds-skeleton>
            {option.description ? (
              <ds-skeleton
                preserveLayout
                isLoading={this.isLoading}
                textVariant={CONTROL_SUPPORTING_TEXT_VARIANT[this.size]}
              >
                <ds-text
                  as="span"
                  variant={CONTROL_SUPPORTING_TEXT_VARIANT[this.size]}
                  color="secondary"
                  textId={descriptionId}
                >
                  {option.description}
                </ds-text>
              </ds-skeleton>
            ) : null}
          </span>
        </div>
      );
    });
  }

  render() {
    const inactive = this.isInactive || this.disabled || this.formDisabled;
    const invalid = this.required && !inactive && !this.hasSelection;
    const selectedIdx = this.options.findIndex(option => option.value === this.value);
    const firstActiveIdx = this.options.findIndex(option => !inactive && !option.isInactive);
    const focusableIdx =
      selectedIdx >= 0 && !inactive && !this.options[selectedIdx]?.isInactive
        ? selectedIdx
        : firstActiveIdx;
    const renderedOptions = this.renderOptions(inactive, focusableIdx);

    return (
      <Host
        role="radiogroup"
        aria-busy={this.isLoading ? 'true' : undefined}
        aria-label={this.showGroupLabel ? this.groupLabel : this.ariaLabel}
        aria-labelledby={this.ariaLabelledby}
        aria-required={this.required ? 'true' : undefined}
        aria-invalid={invalid ? 'true' : undefined}
        class={{
          radio: true,
          'radio--horizontal': this.direction === 'horizontal',
          [`radio--${this.size}`]: true,
          'radio--labeled': this.showGroupLabel,
        }}
      >
        {this.showGroupLabel ? (
          <ds-skeleton preserveLayout isLoading={this.isLoading} textVariant={'text-body-small'}>
            <ds-text
              key="radio-group-label"
              class={`radio__group-label ds-control-section-heading ds-control--${this.size}`}
              as="span"
              variant="text-body-small"
              emphasis
            >
              {this.groupLabel}
            </ds-text>
          </ds-skeleton>
        ) : null}
        <div key="radio-options" class="radio__options">
          {renderedOptions}
        </div>
      </Host>
    );
  }
}
