import {
  Component,
  Element,
  Event,
  EventEmitter,
  h,
  Host,
  Method,
  Prop,
  State,
  Watch,
} from '@stencil/core';
import { resolveSafeUrl } from '../../utils';
import {
  initialView,
  layout,
  updateView,
  type ImageView,
  type ImageViewAction,
  type Size,
} from './image-view';

const commands: Record<ImageViewAction, [string, string]> = {
  'zoom-out': ['Zoom out', 'Minus'],
  'zoom-in': ['Zoom in', 'Plus'],
  rotate: ['Rotate counterclockwise', 'Rotate'],
  reset: ['Reset view', 'FitToScreen'],
  'pan-left': ['Pan left', 'ArrowLeft'],
  'pan-right': ['Pan right', 'ArrowRight'],
  'pan-up': ['Pan up', 'ArrowUp'],
  'pan-down': ['Pan down', 'ArrowDown'],
};
const keys: Record<string, ImageViewAction> = {
  '+': 'zoom-in',
  '=': 'zoom-in',
  '-': 'zoom-out',
  '0': 'reset',
  r: 'rotate',
  R: 'rotate',
  ArrowLeft: 'pan-left',
  ArrowRight: 'pan-right',
  ArrowUp: 'pan-up',
  ArrowDown: 'pan-down',
};

@Component({ tag: 'ds-image-pan-zoom', styleUrl: 'ImagePanZoom.css', scoped: true })
export class ImagePanZoom {
  @Element() el!: HTMLElement;
  /** Relative, HTTP(S) or application-owned blob URL. Replacing it resets the view. */
  @Prop() src!: string;
  /** Describe the content or evidence being inspected. */
  @Prop() alt!: string;
  /** Supply an accessible external toolbar with equivalent actions when hiding the controls. */
  @Prop() hideControls = false;
  /** Current load state, transform and available commands, including changes after resize. */
  @Event() dsViewChange!: EventEmitter<ImageView>;

  @State() private view = initialView('loading');
  @State() private dragging = false;
  private viewport?: HTMLDivElement;
  private observer?: ResizeObserver;
  private frame: Size = { width: 0, height: 0 };
  private image: Size = { width: 1, height: 1 };
  private source?: string;
  private request = 0;
  private reported?: ImageView;
  private pointer?: { id: number; x: number; y: number };

  componentWillLoad() {
    this.load();
  }

  componentDidLoad() {
    this.observe();
  }

  connectedCallback() {
    if (!this.viewport) return;
    if (this.view.status === 'loading') this.load();
    this.observe();
  }

  disconnectedCallback() {
    this.endPan();
    this.observer?.disconnect();
    this.observer = undefined;
    // Ignore completions from this connection even if the same source is reinserted.
    if (this.view.status === 'loading') this.request++;
  }

  @Watch('src')
  load() {
    this.endPan();
    this.request++;
    this.source = resolveSafeUrl(this.src, { protocols: ['https:', 'http:', 'blob:'] });
    this.view = initialView(this.source ? 'loading' : 'error');
  }

  private observe() {
    const viewport = this.viewport;
    if (!viewport) return;
    this.observer = new ResizeObserver(entries => {
      if (!this.el.isConnected) return;
      const { width, height } = entries[0].contentRect;
      if (width === this.frame.width && height === this.frame.height) return;
      this.endPan();
      this.frame = { width, height };
      this.view = updateView(this.image, this.frame, this.view);
    });
    this.observer.observe(viewport);
  }

  private finish(request: number, image?: HTMLImageElement) {
    if (request !== this.request || !this.el.isConnected || this.view.status !== 'loading') return;
    if (!image?.naturalWidth || !image.naturalHeight) {
      this.view = initialView('error');
      return;
    }
    this.image = { width: image.naturalWidth, height: image.naturalHeight };
    this.view = updateView(this.image, this.frame, initialView('ready'));
  }

  private snapshot(): ImageView {
    return { ...this.view, actions: [...this.view.actions] };
  }

  componentDidRender() {
    if (this.el.isConnected && this.reported !== this.view) {
      this.reported = this.view;
      this.dsViewChange.emit(this.snapshot());
    }
  }

  /** Read the latest state without waiting for another change. */
  @Method()
  async getView(): Promise<ImageView> {
    return this.snapshot();
  }

  /** Apply an available toolbar command. Unavailable actions leave the view unchanged. */
  @Method()
  async applyAction(action: ImageViewAction): Promise<ImageView> {
    this.run(action);
    return this.snapshot();
  }

  private run(action: ImageViewAction) {
    if (!this.el.isConnected || !this.view.actions.includes(action)) return;
    this.endPan();
    this.view = updateView(this.image, this.frame, this.view, action);
  }

  private keyDown = (event: KeyboardEvent) => {
    if (
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing ||
      event.defaultPrevented
    )
      return;
    const action = keys[event.key];
    if (!this.view.actions.includes(action)) return;
    event.preventDefault();
    this.run(action);
  };

  private startPan = (event: PointerEvent) => {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      this.pointer ||
      !this.view.actions.some(a => a.startsWith('pan-'))
    )
      return;
    if (!this.el.isConnected) return;
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.dragging = true;
  };

  private move = (event: PointerEvent) => {
    const p = this.pointer;
    if (!p || event.pointerId !== p.id) return;
    const dx = event.clientX - p.x;
    const dy = event.clientY - p.y;
    p.x = event.clientX;
    p.y = event.clientY;
    this.view = updateView(this.image, this.frame, this.view, { dx, dy });
  };

  private endPan = (event?: PointerEvent) => {
    const p = this.pointer;
    if (!p || (event && p.id !== event.pointerId)) return;
    this.pointer = undefined;
    this.dragging = false;
    if (this.viewport?.hasPointerCapture(p.id)) this.viewport.releasePointerCapture(p.id);
  };

  private control(action: ImageViewAction) {
    const [label, icon] = commands[action];
    return (
      <ds-tooltip label={label} size="sm" describedBy={false}>
        <ds-button-unfilled
          variant="icon"
          size="md"
          icon={icon}
          aria-label={label}
          hasBorder={false}
          isInactive={!this.view.actions.includes(action)}
          onDsClick={event => {
            event.stopPropagation();
            this.run(action);
            if (!this.view.actions.includes(action)) this.viewport?.focus({ preventScroll: true });
          }}
        />
      </ds-tooltip>
    );
  }

  render() {
    const { status, zoom, rotation, x, y } = this.view;
    const { width, height, maxX, maxY } = layout(this.image, this.frame, this.view);
    const ready = status === 'ready';
    const request = this.request;
    return (
      <Host data-status={status}>
        <div
          class={{
            'image-view': true,
            'ds-focus-ring': true,
            'pan-x': ready && maxX > 0,
            'pan-y': ready && maxY > 0,
            dragging: this.dragging,
          }}
          ref={el => {
            this.viewport = el;
          }}
          role="region"
          aria-label="Image viewer"
          aria-busy={status === 'loading' ? 'true' : 'false'}
          tabIndex={0}
          aria-description="Use plus and minus to zoom, arrow keys to pan, R to rotate and 0 to reset."
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Plus - 0 R"
          onKeyDown={this.keyDown}
          onPointerDown={this.startPan}
          onPointerMove={this.move}
          onPointerUp={this.endPan}
          onPointerCancel={this.endPan}
          onLostPointerCapture={this.endPan}
        >
          {this.source && status !== 'error' ? (
            <img
              key={request}
              src={this.source}
              alt={this.alt}
              draggable={false}
              hidden={!ready}
              onLoad={e => this.finish(request, e.currentTarget as HTMLImageElement)}
              onError={() => this.finish(request)}
              style={{
                width: width + 'px',
                height: height + 'px',
                transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rotation}deg)`,
              }}
            />
          ) : null}
          {status === 'loading' && <ds-loader />}
          {status === 'error' && (
            <ds-text variant="text-body-medium">Image unavailable. {this.alt}</ds-text>
          )}
        </div>
        <span class="ds-visually-hidden" role="status">
          {ready
            ? `Zoom ${Math.round(zoom * 100)}%, rotation ${(360 - rotation) % 360} degrees counterclockwise`
            : status === 'loading'
              ? 'Loading image'
              : 'Image unavailable'}
        </span>
        {!this.hideControls && (
          <div class="controls" role="group" aria-label="Image controls">
            <div class="actions">
              {this.control('zoom-out')}
              <ds-text as="span" class="level" variant="text-body-small" emphasis>
                {ready ? Math.round(zoom * 100) + '%' : '—'}
              </ds-text>
              {this.control('zoom-in')}
              {this.control('rotate')}
              {this.control('reset')}
            </div>
            <div class="actions">
              {this.control('pan-left')}
              {this.control('pan-up')}
              {this.control('pan-down')}
              {this.control('pan-right')}
            </div>
          </div>
        )}
      </Host>
    );
  }
}
