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
import { imageCommands, initialView, type ImageViewAction } from '../ImagePanZoom/image-view';
import { ConnectionTasks } from '../../utils/connection-tasks';
import type { ModalCloseDetail } from '../Modal/Modal';
import {
  galleryIndex,
  swipeStep,
  type GalleryAction,
  type GalleryImage,
  type GalleryRequest,
} from './gallery-model';

let galleryId = 0;

const progress = {
  download: 'Downloading original…',
  'save-rotation': 'Saving rotation…',
  remove: 'Removing image…',
};

const fileCommands: Record<GalleryAction, [string, string]> = {
  download: ['Download original', 'Download'],
  'save-rotation': ['Save rotation', 'Check'],
  remove: ['Remove image', 'Trash'],
};

@Component({ tag: 'ds-gallery', styleUrl: 'Gallery.css', scoped: true })
export class Gallery {
  @Element() el!: HTMLElement;
  /** Controlled visibility. Set false to accept a close request. */
  @Prop() open = false;
  /** Replace this array to update order, sources, permissions or feedback. */
  @Prop() items: GalleryImage[] = [];
  /** Active image ID. Missing IDs display the first remaining image. */
  @Prop() selectedId?: string;
  /** Requested ID. Update selectedId to accept navigation. */
  @Event() dsGallerySelect!: EventEmitter<string>;
  /** Dismissal request. The application owns open. */
  @Event() dsGalleryClose!: EventEmitter<ModalCloseDetail>;
  /** File action intent. Save rotation reports clockwise degrees relative to the source. */
  @Event() dsGalleryAction!: EventEmitter<GalleryRequest>;

  @State() private view = initialView('loading');
  private readonly hintId = 'ds-gallery-hint-' + ++galleryId;
  private viewer?: HTMLDsImagePanZoomElement;
  private active?: GalleryImage;
  private generation = 0;
  private swipe?: { id: number; x: number; y: number; time: number };
  private readonly tasks = new ConnectionTasks(() => this.el.isConnected);

  componentWillLoad() {
    this.reconcile();
  }

  disconnectedCallback() {
    this.swipe = undefined;
    this.tasks.cancel();
  }

  @Watch('open')
  @Watch('items')
  @Watch('selectedId')
  private reconcile() {
    const item = this.open ? this.items[galleryIndex(this.items, this.selectedId)] : undefined;
    if (this.active?.id !== item?.id || this.active?.src !== item?.src) this.restart();
    this.active = item;
  }

  private restart() {
    this.swipe = undefined;
    this.generation++;
    this.view = initialView('loading');
  }

  componentWillRender() {
    const focused = this.el.ownerDocument.activeElement;
    if (!this.open || !(focused instanceof HTMLElement) || !this.el.contains(focused)) return;
    // Wait for the new image and control disabled states to render. Never steal
    // focus back from a user who has already moved to a different control.
    this.tasks.frame(() => {
      if (!this.open || (focused.isConnected && !focused.matches(':disabled'))) return;
      const doc = this.el.ownerDocument;
      if (doc.activeElement !== doc.body && doc.activeElement !== focused) return;
      if (this.viewer) void this.viewer.setFocus();
      else this.el.querySelector<HTMLElement>('.empty')?.focus();
    });
  }

  private move(step: number) {
    if (!this.open || !this.el.isConnected || !step) return;
    const target = this.items[galleryIndex(this.items, this.selectedId) + step];
    if (target) this.dsGallerySelect.emit(target.id);
  }

  private keyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.isComposing ||
      this.view.zoom !== 1
    )
      return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    this.move(event.key === 'ArrowLeft' ? -1 : 1);
  };

  private startSwipe = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' || this.items.length < 2) return;
    this.swipe =
      event.isPrimary && this.view.zoom === 1
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
        : undefined;
  };

  private endSwipe = (event: PointerEvent) => {
    const start = this.swipe;
    this.swipe = undefined;
    if (!start || event.pointerId !== start.id || this.view.zoom !== 1) return;
    this.move(
      swipeStep(event.clientX - start.x, event.clientY - start.y, event.timeStamp - start.time)
    );
  };

  private button(
    [label, icon]: [string, string],
    run: () => void,
    disabled = false,
    busy = false,
    key?: string
  ) {
    return (
      <ds-tooltip key={key} label={label} size="sm" describedBy={false}>
        <ds-button-unfilled
          size="md"
          variant="icon"
          icon={icon}
          aria-label={label}
          hasBorder={false}
          isInactive={disabled && !busy}
          isLoading={busy}
          onDsClick={event => {
            event.stopPropagation();
            if (this.el.isConnected && this.open && !disabled && !busy) run();
          }}
        />
      </ds-tooltip>
    );
  }

  private command(action: ImageViewAction) {
    return this.button(
      imageCommands[action],
      () => void this.viewer?.applyAction(action),
      !this.view.actions.includes(action)
    );
  }

  private request(item: GalleryImage, action: GalleryAction) {
    const current = this.active;
    if (
      !current ||
      item.id !== current.id ||
      item.src !== current.src ||
      current.busy ||
      current.disabled ||
      !current.actions?.includes(action)
    )
      return;
    if (action === 'save-rotation') {
      if (this.view.status === 'ready' && this.view.rotation)
        this.dsGalleryAction.emit({ id: item.id, action, rotation: this.view.rotation });
    } else this.dsGalleryAction.emit({ id: item.id, action });
  }

  private controls(item: GalleryImage, index: number) {
    const { status, zoom, rotation } = this.view;
    return (
      <div class="toolbar">
        <div class="navigation group" role="group" aria-label="Image navigation">
          {this.button(['Previous image', 'ChevronLeft'], () => this.move(-1), index === 0)}
          <ds-text variant="text-body-small" emphasis as="span" role="status" aria-atomic="true">
            <span class="ds-visually-hidden">{item.title}, </span>
            {index + 1} of {this.items.length}
          </ds-text>
          {this.button(
            ['Next image', 'ChevronRight'],
            () => this.move(1),
            index === this.items.length - 1
          )}
        </div>
        {status === 'error' ? (
          <ds-button-unfilled
            size="sm"
            label="Retry"
            onDsClick={e => {
              e.stopPropagation();
              this.restart();
            }}
          />
        ) : (
          <div class="inspection group" role="group" aria-label="Image controls">
            <div class="group">
              {this.command('zoom-out')}
              <ds-text class="level" as="span" variant="text-body-small" emphasis>
                {status === 'ready' ? Math.round(zoom * 100) + '%' : '—'}
              </ds-text>
              {this.command('zoom-in')}
              {this.command('rotate')}
              {this.command('reset')}
            </div>
            <div class="group">
              {this.command('pan-left')}
              {this.command('pan-up')}
              {this.command('pan-down')}
              {this.command('pan-right')}
            </div>
          </div>
        )}
        <div class="files group">
          {item.actions?.map(action =>
            this.button(
              fileCommands[action],
              () => this.request(item, action),
              !!item.disabled ||
                !!item.busy ||
                (action === 'save-rotation' && (!rotation || status !== 'ready')),
              item.busy === action,
              item.id + ':' + action
            )
          )}
        </div>
      </div>
    );
  }

  render() {
    const item = this.active;
    const generation = this.generation;
    return (
      <Host>
        <ds-modal
          open={this.open}
          fullscreen
          heading={item?.title || 'Gallery'}
          closeAriaLabel="Close gallery"
          ariaDescribedby={this.items.length > 1 ? this.hintId : undefined}
          onDsClose={e => {
            e.preventDefault();
            e.stopPropagation();
            if (this.open && this.el.isConnected) this.dsGalleryClose.emit(e.detail);
          }}
        >
          <div class="gallery">
            <span id={this.hintId} hidden>
              Focus the image and use left and right arrows to change images at fit. When zoomed in,
              arrow keys pan.
            </span>
            {this.open &&
              (item ? (
                [
                  <ds-image-pan-zoom
                    key={generation}
                    ref={el => {
                      this.viewer = el;
                    }}
                    src={item.src}
                    alt={item.alt}
                    hideControls
                    class={{ fitted: this.view.zoom === 1 && this.items.length > 1 }}
                    onKeyDown={this.keyDown}
                    onPointerDown={this.startSwipe}
                    onPointerUp={this.endSwipe}
                    onPointerCancel={() => {
                      this.swipe = undefined;
                    }}
                    onDsViewChange={e => {
                      e.stopPropagation();
                      if (!this.el.isConnected || generation !== this.generation) return;
                      const v = e.detail;
                      if (v.zoom !== 1) this.swipe = undefined;
                      if (
                        v.status !== this.view.status ||
                        v.zoom !== this.view.zoom ||
                        v.rotation !== this.view.rotation ||
                        v.actions.join() !== this.view.actions.join()
                      )
                        this.view = v;
                    }}
                  />,
                  <div class="feedback" role="status">
                    {item.busy ? (
                      <ds-text variant="text-body-small">{progress[item.busy]}</ds-text>
                    ) : (
                      item.error && (
                        <ds-text variant="text-body-small" color="negative">
                          {item.error}
                        </ds-text>
                      )
                    )}
                  </div>,
                  this.controls(item, galleryIndex(this.items, this.selectedId)),
                ]
              ) : (
                <ds-text
                  class="empty"
                  tabindex="-1"
                  role="status"
                  variant="text-body-medium"
                  align="center"
                >
                  No images to review.
                </ds-text>
              ))}
          </div>
        </ds-modal>
      </Host>
    );
  }
}
