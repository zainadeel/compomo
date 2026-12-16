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
  describeChanges,
  fileActions,
  fileSize,
  selectFiles,
  selectionHint,
  statusText,
  typeLabel,
  type FileUploadAction,
  type FileUploadItem,
  type FileUploadSelection,
} from './file-upload-model';

let nextId = 0;
const icons = { preview: 'Eye', cancel: 'Cross', retry: 'Refresh', remove: 'Trash' };

@Component({ tag: 'ds-file-upload', styleUrl: 'FileUpload.css', scoped: true })
export class FileUpload {
  @Element() el!: HTMLElement;

  /** Visible group label, also identifies the native file chooser. */
  @Prop() label = 'Attachments';
  /** Replace the array on change. The latest owner snapshot is authoritative. */
  @Prop() items: FileUploadItem[] = [];
  /** Comma-separated extensions, MIME types or media wildcards. Include extensions for files without a known MIME type. */
  @Prop() accept = '';
  /** Allow more than one file in the list and picker. */
  @Prop() multiple = false;
  /** Total file count including queued, failed and cancelled items. */
  @Prop() maxFiles?: number;
  /** Inclusive per-file limit in bytes. */
  @Prop() maxFileSize?: number;
  /** Use tiles to emphasize thumbnails. */
  @Prop() layout: 'list' | 'tiles' = 'list';
  /** Hide selection and editing actions. Explicitly enabled previews remain available. */
  @Prop() readOnly = false;
  /** Disable selection, drops and all item actions. */
  @Prop() disabled = false;

  /** Accepted files and rejections in selection order. The owner assigns IDs and updates items. */
  @Event() dsFileSelect!: EventEmitter<FileUploadSelection>;
  /** Request a file operation by ID. The component never starts a transfer or deletes a file. */
  @Event() dsFileAction!: EventEmitter<FileUploadAction>;

  @State() private dragging = false;
  @State() private errors: string[] = [];
  @State() private announcement = '';
  private readonly hintId = 'ds-file-upload-hint-' + ++nextId;
  private input?: HTMLInputElement;
  private batch = 0;
  private pendingFocus?: { index: number; action: string };

  @Watch('items')
  itemsChanged(items: FileUploadItem[], previous: FileUploadItem[]) {
    const message = describeChanges(items, previous);
    if (message) this.announcement = message;
    if (items.length < previous.length) this.errors = [];
  }

  @Watch('disabled')
  @Watch('readOnly')
  clearSelectionFeedback() {
    this.dragging = false;
    this.errors = [];
  }

  disconnectedCallback() {
    this.dragging = false;
    this.pendingFocus = undefined;
  }

  componentWillUpdate() {
    const active = (this.el.getRootNode() as Document | ShadowRoot).activeElement;
    const button = active?.closest<HTMLElement>('[data-file-action]');
    const row = button?.closest<HTMLElement>('[data-file-id]');
    if (!row || !button || !this.el.contains(row) || this.disabled) return;
    const action = button.dataset.fileAction as FileUploadAction['action'];
    const item = this.items.find(item => item.id === row.dataset.fileId);
    if (!item || !fileActions(item, this.readOnly).includes(action)) {
      this.pendingFocus = {
        index: item ? this.items.indexOf(item) : Number(row.dataset.index),
        action,
      };
    }
  }

  componentDidUpdate() {
    const pending = this.pendingFocus;
    this.pendingFocus = undefined;
    if (!pending || !this.el.isConnected) return;
    // Do not pull focus back from an owner-opened dialog.
    const active = (this.el.getRootNode() as Document | ShadowRoot).activeElement;
    if (active && active !== this.el.ownerDocument.body) return;
    const rows = this.el.querySelectorAll('[data-file-id]');
    const row = rows[Math.min(pending.index, rows.length - 1)];
    const target =
      row?.querySelector<HTMLDsButtonUnfilledElement>(`[data-file-action="${pending.action}"]`) ??
      row?.querySelector<HTMLDsButtonUnfilledElement>('[data-file-action]');
    if (target) void target.setFocus();
    else this.input?.focus();
  }

  private select(files: File[]) {
    if (!this.el.isConnected || this.disabled || this.readOnly || !files.length) return;
    const result = selectFiles(files, this);
    this.batch++;
    this.errors = result.rejected.map(({ file, message }) => file.name + ' — ' + message);
    this.dsFileSelect.emit(result);
  }

  private dragOver = (event: DragEvent) => {
    const data = event.dataTransfer;
    if (!data?.types.includes('Files')) return;
    event.preventDefault();
    this.dragging = !this.disabled && !this.readOnly;
    data.dropEffect = this.dragging ? 'copy' : 'none';
  };

  private drop = (event: DragEvent) => {
    this.dragging = false;
    const data = event.dataTransfer;
    if (!data?.files.length) return;
    event.preventDefault();
    this.select(Array.from(data.files));
  };

  private action(item: FileUploadItem, action: FileUploadAction['action']) {
    const label = action[0].toUpperCase() + action.slice(1);
    return (
      <ds-tooltip key={action} label={label} describedBy={false} size="sm">
        <ds-button-unfilled
          data-file-action={action}
          variant="icon"
          icon={icons[action]}
          aria-label={label + ' ' + item.name}
          hasBorder={false}
          isInactive={this.disabled}
          onDsClick={event => {
            event.stopPropagation();
            const current = this.items.find(file => file.id === item.id);
            if (
              this.el.isConnected &&
              !this.disabled &&
              current &&
              fileActions(current, this.readOnly).includes(action)
            )
              this.dsFileAction.emit({ id: item.id, action });
          }}
        />
      </ds-tooltip>
    );
  }

  private renderItem(item: FileUploadItem, index: number) {
    const thumbnail = resolveSafeUrl(item.thumbnailUrl, {
      protocols: ['https:', 'http:', 'blob:'],
    });
    const actions = fileActions(item, this.readOnly);
    const uploading = item.status === 'uploading';
    const progress =
      typeof item.progress === 'number' && Number.isFinite(item.progress)
        ? Math.min(100, Math.max(0, Math.round(item.progress)))
        : undefined;
    return (
      <li key={item.id} data-file-id={item.id} data-index={index} class="file">
        <div class="thumbnail">
          <ds-icon name="Document" color="secondary" size="lg" />
          {thumbnail && (
            <img
              key={thumbnail}
              src={thumbnail}
              alt=""
              onError={event => {
                // A changed URL gets a new image node. Late failures only affect the old node.
                (event.currentTarget as HTMLImageElement).hidden = true;
              }}
            />
          )}
        </div>
        <div class="details">
          <ds-text variant="text-body-medium" emphasis>
            {item.name}
          </ds-text>
          <ds-text variant="text-body-small" color="secondary">
            {typeLabel(item.type || '')} · {fileSize(item.size)}
          </ds-text>
          <div class="state">
            {uploading && progress === undefined && <ds-loader size="sm" />}
            {item.status === 'complete' && (
              <ds-icon name="CheckCircle" color="positive" size="sm" />
            )}
            <ds-text
              as="span"
              variant="text-body-small"
              color={item.status === 'failed' ? 'negative' : 'secondary'}
            >
              {statusText(item)}
              {uploading && progress !== undefined ? ' ' + progress + '%' : ''}
            </ds-text>
          </div>
          {uploading && progress !== undefined && (
            <progress max={100} value={progress} aria-label={'Uploading ' + item.name} />
          )}
        </div>
        {actions.length > 0 && (
          <div class="actions">{actions.map(action => this.action(item, action))}</div>
        )}
      </li>
    );
  }

  render() {
    const choose = this.multiple ? 'Choose files' : 'Choose a file';
    return (
      <Host>
        <div
          class="upload ds-field-stack"
          role="group"
          aria-label={this.label}
          aria-disabled={this.disabled ? 'true' : undefined}
          onDragOver={this.dragOver}
          onDragLeave={event => {
            if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
              this.dragging = false;
          }}
          onDrop={this.drop}
        >
          <ds-text variant="text-body-medium" emphasis>
            {this.label}
          </ds-text>
          {!this.readOnly && (
            <div class={{ picker: true, dragging: this.dragging, inactive: this.disabled }}>
              <ds-icon name="Upload" size="lg" color="secondary" />
              <ds-text variant="text-body-medium" align="center">
                <ds-text as="span" color="brand" emphasis>
                  {choose}
                </ds-text>
                {this.multiple ? ' or drop files here' : ' or drop a file here'}
              </ds-text>
              <ds-text
                textId={this.hintId}
                variant="text-body-small"
                color="secondary"
                align="center"
              >
                {selectionHint(this)}
              </ds-text>
              <input
                type="file"
                aria-label={choose + ' for ' + this.label}
                aria-describedby={this.hintId}
                ref={el => {
                  this.input = el;
                }}
                disabled={this.disabled}
                multiple={this.multiple}
                accept={this.accept || undefined}
                onChange={event => {
                  const input = event.currentTarget as HTMLInputElement;
                  const files = Array.from(input.files ?? []);
                  input.value = '';
                  this.select(files);
                }}
              />
            </div>
          )}
          <div role="status" aria-atomic="true" class="errors">
            {this.errors.length > 0 && (
              <ul key={this.batch}>
                {this.errors.map(message => (
                  <li>
                    <ds-text variant="text-body-small" color="negative">
                      {message}
                    </ds-text>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <span role="status" class="ds-visually-hidden">
            {this.announcement}
          </span>
          {this.items.length > 0 ? (
            <ul class={{ files: true, tiles: this.layout === 'tiles' }}>
              {this.items.map((item, index) => this.renderItem(item, index))}
            </ul>
          ) : (
            this.readOnly && (
              <ds-text variant="text-body-small" color="secondary">
                No files attached.
              </ds-text>
            )
          )}
        </div>
      </Host>
    );
  }
}
