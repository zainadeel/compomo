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
import { resolveSafeUrl } from '../../utils';
import {
  documentKind,
  documentTypeLabel,
  type DocumentViewerFile,
  type DocumentPdfOptions,
  type DocumentView,
} from './document-model';
import { PdfSession } from './pdf-session';

// The native text layer needs isolated typography and positioning for renderer-created spans.
@Component({ tag: 'ds-document-viewer', styleUrl: 'DocumentViewer.css', shadow: true })
export class DocumentViewer {
  @Element() el!: HTMLElement;
  /** Replace the array to provide the latest application-owned documents. */
  @Prop() files: DocumentViewerFile[] = [];
  /** Controlled selection. Omit to show the first file. A missing ID requires a new selection. */
  @Prop() selectedId?: string;
  /** PDF.js module and worker factories. Omit for image-only use. */
  @Prop() pdf?: DocumentPdfOptions;
  /** Set false to stop work and release resources when hiding a mounted viewer. */
  @Prop() open = true;
  /** Show a download request button. The application handles permission and download. */
  @Prop() allowDownload = false;
  /** Accessible name for the collection. */
  @Prop() label = 'Documents';

  /** Requested file ID. Set selectedId to accept. */
  @Event() dsDocumentSelect!: EventEmitter<string>;
  /** Request the original file by ID, independent of view transforms. */
  @Event() dsDocumentDownload!: EventEmitter<string>;
  /** Loading, page, zoom and rotation metadata for the active document. */
  @Event() dsDocumentView!: EventEmitter<DocumentView>;

  @State() private view?: DocumentView;
  private session?: PdfSession;
  private viewport?: HTMLDivElement;
  private source?: string;
  private kind?: ReturnType<typeof documentKind>;
  private generation = 0;
  private reported?: DocumentView;
  private loaded = false;

  private get file() {
    return this.selectedId === undefined
      ? this.files[0]
      : this.files.find(f => f.id === this.selectedId);
  }

  componentWillLoad() {
    this.loaded = true;
    this.reset();
  }

  connectedCallback() {
    if (this.loaded) this.reset();
  }

  disconnectedCallback() {
    this.release();
  }

  private release() {
    this.generation++;
    this.session?.dispose();
    this.session = undefined;
  }

  @Watch('open')
  @Watch('pdf')
  private reset() {
    this.release();
    const file = this.open && this.el.isConnected ? this.file : undefined;
    this.source = resolveSafeUrl(file?.src, { protocols: ['https:', 'http:', 'blob:'] });
    this.kind = file && documentKind(file.type);
    this.view = file
      ? {
          id: file.id,
          page: 1,
          pageCount: 0,
          zoom: 1,
          rotation: 0,
          status:
            this.kind === 'unsupported' || (this.kind === 'pdf' && !this.pdf)
              ? 'unsupported'
              : this.source
                ? 'loading'
                : 'error',
        }
      : undefined;
  }

  @Watch('files')
  @Watch('selectedId')
  private reconcile() {
    const file = this.file;
    if (
      file?.id !== this.view?.id ||
      (file &&
        (documentKind(file.type) !== this.kind ||
          resolveSafeUrl(file.src, { protocols: ['https:', 'http:', 'blob:'] }) !== this.source))
    )
      this.reset();
  }

  componentDidRender() {
    const view = this.view;
    if (!this.el.isConnected || !this.open || !view) return;
    if (
      this.kind === 'pdf' &&
      view.status === 'loading' &&
      !this.session &&
      this.viewport &&
      this.pdf &&
      this.source
    ) {
      const generation = this.generation;
      this.session = new PdfSession(
        this.viewport,
        count => {
          if (generation === this.generation && this.view && this.view.status !== 'ready')
            this.view = { ...this.view, pageCount: count, status: 'ready' };
        },
        () => {
          if (generation === this.generation && this.view)
            this.view = { ...this.view, status: 'error' };
        }
      );
      void this.session.open(this.source, this.pdf);
    }
    if (this.reported !== view) {
      this.reported = view;
      this.dsDocumentView.emit({ ...view });
    }
  }

  private change(update: Partial<Pick<DocumentView, 'page' | 'zoom' | 'rotation'>>) {
    const view = this.view;
    if (!this.session || !view?.pageCount) return;
    const next = { ...view, ...update, status: 'loading' as const };
    if (next.page < 1 || next.page > view.pageCount || next.zoom < 0.5 || next.zoom > 4) return;
    this.view = next;
    this.session.show(next);
    // Preserve keyboard focus when the activated control becomes disabled.
    if (
      (update.page !== undefined && (next.page === 1 || next.page === view.pageCount)) ||
      (update.zoom !== undefined && (next.zoom === 0.5 || next.zoom === 4)) ||
      (update.rotation === 0 && update.zoom === 1)
    )
      this.viewport?.focus({ preventScroll: true });
  }

  private button(label: string, icon: string, run: () => void, inactive = false) {
    return (
      <ds-tooltip label={label} size="sm" describedBy={false}>
        <ds-button-unfilled
          size="md"
          variant="icon"
          icon={icon}
          aria-label={label}
          hasBorder={false}
          isInactive={inactive}
          onDsClick={event => {
            event.stopPropagation();
            if (!inactive && this.open && this.el.isConnected) run();
          }}
        />
      </ds-tooltip>
    );
  }

  private controls({ page, pageCount, zoom, rotation }: DocumentView) {
    return (
      <div class="tools">
        <div class="group" role="group" aria-label="PDF pages">
          {this.button(
            'Previous page',
            'ChevronLeft',
            () => this.change({ page: page - 1 }),
            page <= 1
          )}
          <ds-text as="span" variant="text-body-small" emphasis>
            Page {page} of {pageCount}
          </ds-text>
          {this.button(
            'Next page',
            'ChevronRight',
            () => this.change({ page: page + 1 }),
            page >= pageCount
          )}
        </div>
        <div class="group" role="group" aria-label="PDF view">
          {this.button('Zoom out', 'Minus', () => this.change({ zoom: zoom - 0.5 }), zoom <= 0.5)}
          <ds-text as="span" variant="text-body-small" emphasis>
            {Math.round(zoom * 100)}%
          </ds-text>
          {this.button('Zoom in', 'Plus', () => this.change({ zoom: zoom + 0.5 }), zoom >= 4)}
          {this.button('Rotate counterclockwise', 'Rotate', () =>
            this.change({ rotation: (rotation + 270) % 360 })
          )}
          {this.button(
            'Reset view',
            'FitToScreen',
            () => this.change({ rotation: 0, zoom: 1 }),
            rotation === 0 && zoom === 1
          )}
        </div>
      </div>
    );
  }

  private message(text: string, retry = false) {
    return (
      <div class="notice">
        <ds-text variant="text-body-medium" align="center" role="status">
          {text}
        </ds-text>
        {retry && (
          <ds-button-unfilled
            label="Retry"
            size="sm"
            onDsClick={e => {
              e.stopPropagation();
              void this.el.shadowRoot?.querySelector('ds-select')?.setFocus();
              this.reset();
            }}
          />
        )}
      </div>
    );
  }

  private content(file: DocumentViewerFile, view: DocumentView) {
    if (view.status === 'unsupported')
      return this.message(
        this.kind === 'pdf'
          ? 'PDF viewing is not configured.'
          : 'Preview unavailable for this file type.'
      );
    if (view.status === 'error') return this.message('Could not open ' + file.name + '.', true);
    const generation = this.generation;
    if (this.kind === 'image')
      return (
        <ds-image-pan-zoom
          key={generation}
          src={this.source!}
          alt={file.alt || file.name}
          onDsViewChange={event => {
            event.stopPropagation();
            if (generation !== this.generation || !this.el.isConnected) return;
            const { status, zoom, rotation } = event.detail;
            if (
              this.view?.status !== status ||
              this.view.zoom !== zoom ||
              this.view.rotation !== rotation
            )
              this.view = {
                ...view,
                status,
                zoom,
                rotation,
                pageCount: status === 'ready' ? 1 : 0,
              };
          }}
        />
      );
    const loading = view.status === 'loading';
    return (
      <div class="pdf" key={generation}>
        <div class="stage">
          <div
            class="viewport ds-focus-ring"
            tabIndex={0}
            role="region"
            aria-label={file.name + ', page ' + view.page}
            aria-busy={String(loading)}
            ref={el => {
              this.viewport = el;
            }}
          />
          {loading && (
            <div class="busy">
              <ds-loader />
            </div>
          )}
        </div>
        <span class="ds-visually-hidden" role="status" aria-atomic="true">
          {loading
            ? 'Loading page ' + view.page
            : 'Page ' +
              view.page +
              ' of ' +
              view.pageCount +
              ', zoom ' +
              Math.round(view.zoom * 100) +
              '%, rotation ' +
              view.rotation +
              ' degrees.'}
        </span>
        {view.pageCount > 0 && this.controls(view)}
      </div>
    );
  }

  render() {
    const file = this.file;
    const view = this.view;
    return (
      <Host hidden={!this.open}>
        {this.open && (
          <section aria-label={this.label}>
            {this.files.length > 0 && (
              <div class="header">
                <ds-select
                  aria-label="Document"
                  width="fill"
                  allowClear={false}
                  placeholder="Choose a file"
                  value={file?.id ?? ''}
                  options={this.files.map(f => ({ label: f.name, value: f.id }))}
                  onDsChange={event => {
                    event.stopPropagation();
                    (event.target as HTMLDsSelectElement).value = this.file?.id ?? '';
                    const id = event.detail;
                    if (this.open && typeof id === 'string' && this.files.some(f => f.id === id))
                      this.dsDocumentSelect.emit(id);
                  }}
                />
                {file && (
                  <ds-text variant="text-body-small" color="secondary" as="span">
                    {documentTypeLabel(file.type)}
                  </ds-text>
                )}
                {file &&
                  this.allowDownload &&
                  this.button('Download original', 'Download', () => {
                    if (this.allowDownload && file.id === this.file?.id)
                      this.dsDocumentDownload.emit(file.id);
                  })}
              </div>
            )}
            {!this.files.length
              ? this.message('No documents to review.')
              : !file || !view
                ? this.message('Choose a document to view.')
                : this.content(file, view)}
          </section>
        )}
      </Host>
    );
  }
}
