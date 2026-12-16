import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../../../dist/components/ds-file-upload.js';
import '../../../../dist/components/ds-button-unfilled.js';
import '../../../../dist/components/ds-text.js';
import '../../../../dist/components/ds-modal.js';
import '../../../../dist/components/ds-gallery.js';
import '../../../../dist/components/ds-document-viewer.js';
import { pdf } from '../../../../.storybook/pdf';
import type { FileUploadItem, FileUploadAction, FileUploadSelection } from './file-upload-model';

export default {
  title: 'Forms/FileUpload',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The application assigns unique IDs and replaces the items array after each change. It owns transfers, previews, blob URLs and server validation. Ignore stale callbacks for removed files or earlier attempts. Files with the same case-sensitive name and byte size as an existing or earlier accepted file are duplicates. Only accepted files consume slots. When handling Remove, stop any queued or active transfer and remove the item to free its slot. Include extensions alongside MIME types for files with unknown types.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const label = {
  id: 'label',
  name: 'Dispatch label.svg',
  size: 1621,
  type: 'image/svg+xml',
  status: 'complete',
  previewable: true,
  thumbnailUrl: './dispatch-label.svg',
} satisfies FileUploadItem;
const manifest: FileUploadItem = {
  id: 'manifest',
  name: 'Delivery manifest.pdf',
  size: 912382,
  type: 'application/pdf',
  status: 'uploading',
  progress: 65,
};
const receipt: FileUploadItem = {
  id: 'receipt',
  name: 'Signed receipt.jpg',
  size: 1802400,
  type: 'image/jpeg',
  status: 'failed',
  error: 'Connection lost. Retry when online.',
};

function demo(
  signal: AbortSignal,
  initial: FileUploadItem[],
  layout: 'list' | 'tiles',
  readOnly = false
) {
  let upload: HTMLDsFileUploadElement;
  let gallery: HTMLDsGalleryElement;
  let modal: HTMLDsModalElement;
  let documents: HTMLDsDocumentViewerElement;
  let sequence = 0;
  const urls = new Map<string, string>();
  const release = () => {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  };
  signal.addEventListener('abort', release, { once: true });

  const select = (event: CustomEvent<FileUploadSelection>) => {
    const added = event.detail.files.map((file): FileUploadItem => {
      const id = 'local-' + ++sequence;
      const { name, size, type } = file;
      const src = URL.createObjectURL(file);
      urls.set(id, src);
      return {
        id,
        name,
        size,
        type,
        status: 'queued',
        thumbnailUrl: type.startsWith('image/') ? src : undefined,
      };
    });
    upload.items = [...upload.items, ...added];
  };
  const preview = (id: string) => {
    const ready = upload.items.flatMap(({ id, name, type, status }) => {
      const src = id === label.id ? label.thumbnailUrl : urls.get(id);
      return status === 'complete' && src && type ? [{ id, name, type, src }] : [];
    });
    const selected = ready.find(file => file.id === id);
    if (!selected) return;
    if (selected.type === 'application/pdf') {
      documents.files = ready.filter(file => file.type === 'application/pdf');
      documents.selectedId = id;
      documents.open = true;
      modal.open = true;
      return;
    }
    gallery.items = ready
      .filter(file => file.type.startsWith('image/'))
      .map(file => ({
        id: file.id,
        src: file.src,
        title: file.name,
        alt:
          file.id === label.id
            ? 'Northline shipment NF-78041 for Riverport Terminal, bay C14'
            : file.name,
      }));
    gallery.selectedId = id;
    gallery.open = true;
  };
  const act = (event: CustomEvent<FileUploadAction>) => {
    const { action, id } = event.detail;
    if (action === 'preview') {
      preview(id);
      return;
    }
    if (action === 'remove') {
      upload.items = upload.items.filter(item => item.id !== id);
      const url = urls.get(id);
      if (url) URL.revokeObjectURL(url);
      urls.delete(id);
      return;
    }
    upload.items = upload.items.map(item =>
      item.id === id
        ? {
            ...item,
            status: 'queued',
            progress: undefined,
            error: undefined,
          }
        : item
    );
  };
  const advance = () => {
    upload.items = upload.items.map(item => {
      if (item.status === 'queued') return { ...item, status: 'uploading', progress: 35 };
      if (item.status === 'uploading')
        return { ...item, status: 'complete', progress: 100, previewable: urls.has(item.id) };
      return item;
    });
  };
  return html` <div
    style="display:grid;gap:var(--dimension-space-150);max-width:var(--dimension-form-width-xl)"
  >
    <ds-file-upload
      label="Delivery documents"
      multiple
      accept="application/pdf,image/jpeg,image/png"
      max-files="6"
      max-file-size="5242880"
      layout=${layout}
      .readOnly=${readOnly}
      .items=${initial}
      ${ref(el => {
        if (el) upload = el as HTMLDsFileUploadElement;
        else release();
      })}
      @dsFileSelect=${select}
      @dsFileAction=${act}
    ></ds-file-upload>
    ${readOnly
      ? null
      : html`
          <ds-text variant="text-body-small" color="secondary"
            >Select a file and advance twice to simulate an upload. Choose Preview on the uploaded
            file to inspect an image or read a PDF. Files stay on this device.</ds-text
          >
          <ds-button-unfilled label="Advance transfers" @dsClick=${advance}></ds-button-unfilled>
        `}
    <ds-gallery
      ${ref(el => {
        if (el) gallery = el as HTMLDsGalleryElement;
      })}
      @dsGallerySelect=${(event: CustomEvent<string>) => {
        gallery.selectedId = event.detail;
      }}
      @dsGalleryClose=${() => {
        gallery.open = false;
      }}
    ></ds-gallery>
    <ds-modal
      heading="Document preview"
      modal-width="lg"
      ${ref(el => {
        if (el) modal = el as HTMLDsModalElement;
      })}
      @dsAfterClose=${() => {
        documents.open = false;
        documents.files = [];
      }}
    >
      <ds-document-viewer
        ${ref(el => {
          if (el) documents = el as HTMLDsDocumentViewerElement;
        })}
        .open=${false}
        .pdf=${pdf}
        @dsDocumentSelect=${(event: CustomEvent<string>) => {
          documents.selectedId = event.detail;
        }}
      ></ds-document-viewer>
      <ds-button-unfilled
        slot="footer"
        label="Done"
        @dsClick=${() => {
          modal.open = false;
        }}
      ></ds-button-unfilled>
    </ds-modal>
  </div>`;
}

export const SelectAndUpload: Story = {
  render: (_, { abortSignal }) => demo(abortSignal, [], 'list'),
};
export const TransferStates: Story = {
  render: (_, { abortSignal }) =>
    demo(
      abortSignal,
      [
        label,
        manifest,
        receipt,
        { ...manifest, id: 'new', name: 'Inspection.pdf', status: 'queued' },
        { ...receipt, id: 'cancelled', name: 'Loading bay.jpg', status: 'cancelled' },
      ],
      'list'
    ),
};
export const Tiles: Story = {
  render: (_, { abortSignal }) => demo(abortSignal, [label, manifest, receipt], 'tiles'),
};
export const ReadOnly: Story = {
  render: (_, { abortSignal }) => demo(abortSignal, [label], 'list', true),
};
export const Disabled: Story = {
  render: () =>
    html`<ds-file-upload label="Supporting documents" disabled .items=${[label]}></ds-file-upload>`,
};
