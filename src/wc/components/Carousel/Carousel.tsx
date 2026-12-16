import { Component, Element, Event, EventEmitter, h, Prop, State, Watch } from '@stencil/core';
import { ConnectionTasks } from '../../utils/connection-tasks';
import {
  positionAt,
  samePosition,
  stepOffset,
  type CarouselItem,
  type CarouselChange,
  type CarouselPosition,
} from './carousel-model';

/** @slot - Give each retained content root a slot name matching its item's ID. */
// Native named slots keep editors and framework-owned children mounted as the order changes.
@Component({ tag: 'ds-carousel', styleUrl: 'Carousel.css', shadow: true })
export class Carousel {
  @Element() el!: HTMLElement;
  /** Ordered descriptors. Replace the array when adding, removing or reordering items. */
  @Prop() items: CarouselItem[] = [];
  /** Accessible name of the collection. */
  @Prop() label = 'Items';
  /** Show a strip sized by its content or one full-width item. */
  @Prop() presentation: 'strip' | 'single' = 'strip';
  /** Reveal this ID initially and whenever it changes. Users can still scroll independently. */
  @Prop() activeId?: string;
  /** Show the range of fully visible items between the navigation controls. */
  @Prop() showPosition = true;
  /** Make each passive media item an expansion button. Leave off for interactive content. */
  @Prop() expandable = false;

  /** Measured position after layout, external requests, controls or settled native scrolling. */
  @Event() dsCarouselChange!: EventEmitter<CarouselChange>;
  /** Requested media ID. The application owns any viewer. */
  @Event() dsCarouselExpand!: EventEmitter<string>;

  @State() private position: CarouselPosition = {
    visibleIds: [],
    fullyVisibleIds: [],
    canPrevious: false,
    canNext: false,
  };
  private track?: HTMLDivElement;
  private observer?: ResizeObserver;
  private readonly tasks = new ConnectionTasks(() => this.el.isConnected);
  private frame?: number;
  private settleTimer?: ReturnType<typeof setTimeout>;
  private pending?: { left: number; source: 'next' | 'previous' };
  private requested?: string;
  private dirty = false;
  private measured = false;
  private lastLeft = 0;
  private lastWidth = 0;
  private lastMax = 0;

  componentWillLoad() {
    this.requested = this.activeId;
  }

  componentDidLoad() {
    this.connect();
  }

  connectedCallback() {
    if (this.track) this.connect();
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    this.observer = undefined;
    this.tasks.cancel();
    this.frame = undefined;
    this.track?.removeEventListener('scrollend', this.settle);
    if (this.pending && this.track)
      this.track.scrollTo({ left: this.track.scrollLeft, behavior: 'instant' });
    this.cancelScroll();
  }

  private connect() {
    if (!this.el.isConnected || !this.track) return;
    this.track.addEventListener('scrollend', this.settle);
    this.observer = new ResizeObserver(this.layout);
    this.observeSlides();
  }

  @Watch('items')
  @Watch('presentation')
  private changed() {
    this.dirty = true;
  }

  @Watch('activeId')
  private reveal() {
    this.requested = this.activeId;
    this.layout();
  }

  componentDidUpdate() {
    if (!this.dirty) return;
    this.dirty = false;
    this.observeSlides();
  }

  private observeSlides() {
    if (!this.track || !this.observer) return;
    this.observer.disconnect();
    this.observer.observe(this.track);
    for (const slide of Array.from(this.track.children)) this.observer.observe(slide);
    this.layout();
  }

  private read() {
    const track = this.track!;
    const slides = Array.from(track.children, element => {
      const node = element as HTMLElement;
      return { id: node.dataset.id!, start: node.offsetLeft, width: node.offsetWidth };
    });
    const width = track.clientWidth;
    const max = Math.max(0, track.scrollWidth - width);
    const left = Math.max(0, Math.min(track.scrollLeft, max));
    return { slides, width, max, left };
  }

  private layout = () => {
    if (this.frame != null || !this.track || !this.el.isConnected) return;
    this.frame = this.tasks.frame(() => {
      this.frame = undefined;
      const { slides, width, max } = this.read();
      if (!width) return;
      const target = slides.find(s => s.id === this.requested && s.width);
      const anchor = target ?? slides.find(s => s.id === this.position.activeId);
      if (target) this.requested = undefined;
      this.cancelScroll();
      this.track!.scrollTo({ left: Math.min(anchor?.start ?? 0, max), behavior: 'instant' });
      this.sync(target ? 'external' : 'layout', anchor?.id);
    });
  };

  private sync(source: CarouselChange['source'], preferred?: string) {
    const { slides, width, max, left } = this.read();
    if (!width) return;
    this.lastLeft = left;
    this.lastWidth = width;
    this.lastMax = max;
    const next = positionAt(slides, left, width, max, preferred);
    if (this.measured && samePosition(this.position, next)) return;
    const focused = this.el.shadowRoot?.activeElement as HTMLElement | null;
    const slide = focused?.closest<HTMLElement>('[data-id]');
    const node = (this.el.getRootNode() as Document | ShadowRoot).activeElement;
    const slot =
      node instanceof HTMLElement && this.el.contains(node)
        ? node.closest('[slot]')?.getAttribute('slot')
        : undefined;
    const focusedId = slide?.dataset.id ?? slot;
    if (
      (focusedId && !next.visibleIds.includes(focusedId)) ||
      (!next.canNext && focused?.closest('.next')) ||
      (!next.canPrevious && focused?.closest('.previous'))
    )
      this.track?.focus({ preventScroll: true });
    this.measured = true;
    this.position = next;
    this.dsCarouselChange.emit({
      ...next,
      visibleIds: [...next.visibleIds],
      fullyVisibleIds: [...next.fullyVisibleIds],
      source,
    });
  }

  private cancelScroll() {
    clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
    this.pending = undefined;
  }

  private settle = (event?: Event) => {
    if (!this.el.isConnected || !this.settleTimer) return;
    const pending = this.pending;
    const track = this.track!;
    // WebKit can re-snap before ResizeObserver or the new slot order has settled.
    // Reconcile that shift against the previous active ID, just like a resize.
    if (
      this.frame != null ||
      this.dirty ||
      track.clientWidth !== this.lastWidth ||
      track.scrollWidth - track.clientWidth !== this.lastMax
    ) {
      this.cancelScroll();
      this.layout();
      return;
    }
    const left = track.scrollLeft;
    const reached = pending && Math.abs(left - pending.left) <= 1;
    // A previous scroll can finish just after the next button request starts.
    if (event && pending && !reached) return;
    this.cancelScroll();
    // A reveal can share its final offset with several other items.
    if (!pending && Math.abs(left - this.lastLeft) <= 1) return;
    this.sync(reached ? pending.source : 'scroll');
  };

  private scroll = () => {
    if (!this.el.isConnected) return;
    clearTimeout(this.settleTimer);
    // Fallback for engines without scrollend and interrupted snap animations.
    this.settleTimer = setTimeout(this.settle, 150);
  };

  private move(step: -1 | 1) {
    if (!this.el.isConnected || !this.track) return;
    const { slides, left, max } = this.read();
    const target = stepOffset(slides, this.pending?.left ?? left, max, step);
    this.pending = { left: target, source: step === 1 ? 'next' : 'previous' };
    // Only animate deliberate steps. Native re-snapping during a layout change
    // must not start a competing smooth scroll back to the old anchor.
    this.track.scrollTo({
      left: target,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    this.scroll();
  }

  private keyDown = (e: KeyboardEvent) => {
    if (
      e.target !== this.track ||
      e.defaultPrevented ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      e.isComposing
    )
      return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    this.move(e.key === 'ArrowLeft' ? -1 : 1);
  };

  private control(step: -1 | 1) {
    const previous = step === -1;
    const label = previous ? 'Previous item' : 'Next item';
    return (
      <ds-tooltip label={label} size="sm" describedBy={false}>
        <ds-button-unfilled
          class={previous ? 'previous' : 'next'}
          variant="icon"
          icon={previous ? 'ChevronLeft' : 'ChevronRight'}
          size="md"
          aria-label={label}
          hasBorder={false}
          isInactive={previous ? !this.position.canPrevious : !this.position.canNext}
          onDsClick={e => {
            e.stopPropagation();
            this.move(step);
          }}
        />
      </ds-tooltip>
    );
  }

  render() {
    const count = this.items.length;
    const { visibleIds, fullyVisibleIds, canPrevious, canNext } = this.position;
    const range = fullyVisibleIds.length ? fullyVisibleIds : visibleIds;
    const first = this.items.findIndex(item => item.id === range[0]) + 1;
    const last = this.items.findIndex(item => item.id === range[range.length - 1]) + 1;
    const overflow = canPrevious || canNext;
    return (
      <section role="region" aria-label={this.label} aria-roledescription="carousel">
        <div
          class={{ track: true, 'ds-focus-ring': true, single: this.presentation === 'single' }}
          role="group"
          aria-label="Slides"
          ref={el => {
            this.track = el;
          }}
          tabIndex={overflow ? 0 : -1}
          onScroll={this.scroll}
          onKeyDown={this.keyDown}
        >
          {this.items.map((item, i) => (
            <div
              key={item.id}
              data-id={item.id}
              class="slide"
              role="group"
              aria-roledescription="slide"
              aria-label={item.label + ', ' + (i + 1) + ' of ' + count}
              inert={this.measured && !visibleIds.includes(item.id)}
            >
              <slot name={item.id} onSlotchange={this.layout} />
              {this.expandable && (
                <button
                  type="button"
                  aria-label={'Expand ' + item.label}
                  class="expand ds-focus-ring-inset"
                  onClick={event => {
                    if (
                      this.el.isConnected &&
                      this.expandable &&
                      this.items.some(it => it.id === item.id)
                    ) {
                      // WebKit can leave pointer focus on the track. Give the opener
                      // focus before the owner opens a dialog and captures its return target.
                      (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true });
                      this.dsCarouselExpand.emit(item.id);
                    }
                  }}
                >
                  <span class="badge">
                    <ds-icon name="ArrowsDiagonal" size="md" />
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
        {!count && (
          <ds-text variant="text-body-small" color="secondary">
            No items to display.
          </ds-text>
        )}
        {overflow && count > 1 && (
          <div class="controls">
            {this.control(-1)}
            <ds-text
              variant="text-body-small"
              as="span"
              emphasis
              class={{ 'ds-visually-hidden': !this.showPosition }}
              role="status"
              aria-atomic="true"
            >
              {first > 0 && (first === last ? String(first) : first + '–' + last) + ' of ' + count}
            </ds-text>
            {this.control(1)}
          </div>
        )}
      </section>
    );
  }
}
