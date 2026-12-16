import {
  Component,
  Element,
  Event,
  EventEmitter,
  h,
  Host,
  Prop,
  State,
  Watch,
} from '@stencil/core';
import { startListDrag } from './list-drag';
import { proposeMove, type ReorderableListItem, type ListReorderDetail } from './reorder-model';

/**
 * @slot - Give each projected content root a slot name matching its item's ID.
 */
// Native named slots let us reorder the presentation without detaching consumer-owned editors.
@Component({ tag: 'ds-reorderable-list', styleUrl: 'ReorderableList.css', shadow: true })
export class ReorderableList {
  @Element() el!: HTMLElement;

  /** Ordered row descriptors. Replace this array to accept a proposal or supply a new order. */
  @Prop() items: ReorderableListItem[] = [];
  /** Accessible name for the ordered list. */
  @Prop() label = 'Items';
  /** Hide the reorder controls. The owner controls the projected content independently. */
  @Prop() readOnly = false;
  /** Leave handles visible but disable all movement. */
  @Prop() disabled = false;

  /** Proposed order with the moved ID and zero-based indices. The original array stays unchanged. */
  @Event() dsListReorder!: EventEmitter<ListReorderDetail>;

  @State() private move?: { from: number; to: number; pointer: boolean };
  @State() private announcement = '';
  private list!: HTMLOListElement;
  private cancelDrag?: () => void;
  private suppressClick = false;
  private restore?: HTMLElement;

  @Watch('items')
  @Watch('readOnly')
  @Watch('disabled')
  private interrupt() {
    this.cancelDrag?.();
    if (this.move) this.cancel();
  }

  disconnectedCallback() {
    this.interrupt();
    this.restore = undefined;
    this.announcement = '';
  }

  componentWillUpdate() {
    const active =
      this.el.shadowRoot!.activeElement ??
      (this.el.getRootNode() as ShadowRoot | Document).activeElement;
    if (active instanceof HTMLElement && (this.list.contains(active) || this.el.contains(active))) {
      this.restore = active;
    }
  }

  componentDidUpdate() {
    const target = this.restore;
    this.restore = undefined;
    if (!target?.isConnected) return;
    if (this.el.ownerDocument.activeElement === this.el.ownerDocument.body)
      target.focus({ preventScroll: true });
    if (
      !this.cancelDrag &&
      this.el.shadowRoot!.activeElement === target &&
      target.matches('.handle')
    ) {
      target.closest('li')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  private get locked() {
    return this.readOnly || this.disabled || this.items.length < 2 || !this.el.isConnected;
  }

  private handleAt(index: number) {
    return this.list.children[index]?.querySelector<HTMLButtonElement>('.handle');
  }

  private cancel() {
    this.move = undefined;
    this.announcement = 'Move cancelled.';
  }

  private request(from: number, to: number) {
    this.move = undefined;
    if (this.locked) return;
    const detail = proposeMove(this.items, from, to);
    if (!detail) {
      this.announcement = 'Position unchanged.';
      return;
    }
    this.announcement =
      'Requested ' +
      this.items[from].label +
      ' at position ' +
      (to + 1) +
      ' of ' +
      this.items.length +
      '.';
    this.dsListReorder.emit(detail);
  }

  private begin(event: PointerEvent, from: number) {
    if (this.locked || this.cancelDrag || event.button !== 0 || !event.isPrimary) return;
    this.suppressClick = false;
    if (this.move?.from === from) return;
    if (this.move) this.cancel();
    this.cancelDrag = startListDrag(
      event,
      this.list,
      from,
      to => {
        if (this.move?.to !== to) this.move = { from, to, pointer: true };
      },
      (dragged, to) => {
        this.cancelDrag = undefined;
        this.suppressClick = dragged || to === undefined;
        if (to === undefined) this.cancel();
        else if (dragged) this.request(from, to);
      }
    );
  }

  private toggle(event: MouseEvent, from: number) {
    if (this.locked || this.cancelDrag || (event.detail && this.suppressClick)) return;
    this.handleAt(from)?.focus({ preventScroll: true });
    if (this.move?.from === from) {
      this.request(from, this.move.to);
      return;
    }
    this.move = { from, to: from, pointer: false };
    this.announcement =
      this.items[from].label +
      ', position ' +
      (from + 1) +
      ' of ' +
      this.items.length +
      '. Use arrow keys to move, Enter to apply or Escape to cancel.';
  }

  private choose(index: number) {
    if (!this.move) return;
    const { from } = this.move;
    const to = Math.max(0, Math.min(index, this.items.length - 1));
    this.move = { from, to, pointer: false };
    const limit =
      to === 0 ? 'First position. ' : to === this.items.length - 1 ? 'Last position. ' : '';
    this.announcement =
      limit + this.items[from].label + ', position ' + (to + 1) + ' of ' + this.items.length + '.';
  }

  private key(event: KeyboardEvent, id: string) {
    if (this.locked || this.cancelDrag || event.ctrlKey || event.metaKey) return;
    // An owner can accept several keyboard steps before the keyed rows repaint.
    const index = this.items.findIndex(item => item.id === id);
    if (index < 0) return;
    const { key } = event;
    const delta = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
    if (!this.move && event.altKey && delta) {
      event.preventDefault();
      if (this.items[index + delta]) this.request(index, index + delta);
      else this.announcement = delta < 0 ? 'Already first.' : 'Already last.';
      return;
    }
    if (this.move?.from !== index) return;
    if (key === 'Escape') {
      event.stopPropagation();
      this.handleAt(index)?.focus();
      this.cancel();
    } else if (delta) this.choose(this.move.to + delta);
    else if (key === 'Home' || key === 'End')
      this.choose(key === 'Home' ? 0 : this.items.length - 1);
    else return;
    event.preventDefault();
  }

  private controls(item: ReorderableListItem, index: number) {
    // Pointer geometry and staged controls belong to this rendered order only.
    const items = this.items;
    const pending = () =>
      items === this.items && this.move?.from === index && !this.move.pointer
        ? this.move
        : undefined;
    const active = pending();
    const to = active?.to ?? index;
    return (
      <div
        class="controls"
        // Keep editor focus during drag and preserve tap activation on WebKit.
        onMouseDown={(event: MouseEvent) => event.preventDefault()}
        onKeyDown={(event: KeyboardEvent) => this.key(event, item.id)}
        onFocusout={(event: FocusEvent) => {
          if (
            pending() &&
            !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)
          )
            this.cancel();
        }}
      >
        <button
          type="button"
          class="handle move-button ds-focus-ring"
          disabled={this.disabled || this.items.length < 2}
          aria-label={'Reorder ' + item.label}
          aria-describedby="instructions"
          aria-pressed={String(!!active)}
          onPointerDown={(event: PointerEvent) => {
            if (items === this.items) this.begin(event, index);
            else this.suppressClick = true;
          }}
          onClick={(event: MouseEvent) => {
            if (items === this.items) this.toggle(event, index);
          }}
        >
          <ds-icon name="DragDots" size="md" color="inherit" />
        </button>
        {active && (
          <div class="actions">
            <div class="position">
              <ds-text as="span" variant="text-body-small" emphasis>
                Position {to + 1} of {this.items.length}
              </ds-text>
              {[-1, 1].map(step => (
                <button
                  type="button"
                  class="move-button ds-focus-ring"
                  aria-label={'Move ' + item.label + (step < 0 ? ' up' : ' down')}
                  aria-disabled={String(!this.items[to + step])}
                  onClick={() => {
                    const move = pending();
                    if (move && items[move.to + step]) this.choose(move.to + step);
                  }}
                >
                  <ds-icon
                    name={step < 0 ? 'ChevronUp' : 'ChevronDown'}
                    size="md"
                    color="inherit"
                  />
                </button>
              ))}
            </div>
            <div class="confirmation">
              <ds-button-unfilled
                size="sm"
                label="Cancel"
                onDsClick={event => {
                  event.stopPropagation();
                  if (!pending()) return;
                  this.handleAt(index)?.focus();
                  this.cancel();
                }}
              />
              <ds-button-filled
                size="sm"
                label="Done"
                onDsClick={event => {
                  event.stopPropagation();
                  const move = pending();
                  if (!move) return;
                  this.handleAt(index)?.focus();
                  this.request(index, move.to);
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  render() {
    const move = this.move;
    return (
      <Host>
        <span class="ds-visually-hidden" id="instructions">
          Drag or activate to change position. Alt plus Up or Down moves one place.
        </span>
        <ol role="list" aria-label={this.label} ref={el => (this.list = el!)}>
          {this.items.map((item, index) => (
            <li
              key={item.id}
              class={{
                before: move?.to === index && move.from > index,
                after: move?.to === index && move.from < index,
                dragging: move?.from === index && move.pointer,
                selected: move?.from === index,
              }}
            >
              <div class="surface">
                {!this.readOnly && this.controls(item, index)}
                <div class="content" key="content">
                  <slot name={item.id} onSlotchange={() => this.interrupt()} />
                </div>
              </div>
            </li>
          ))}
        </ol>
        <div class="ds-visually-hidden" role="status" aria-atomic="true">
          {this.announcement}
        </div>
      </Host>
    );
  }
}
