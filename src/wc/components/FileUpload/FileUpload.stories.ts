import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../../../dist/components/ds-file-upload.js';
import '../../../../dist/components/ds-button-unfilled.js';
import '../../../../dist/components/ds-text.js';
import '../../../../dist/components/ds-modal.js';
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

const label: FileUploadItem = {
  id: 'label',
  name: 'Dispatch label.svg',
  size: 1621,
  type: 'image/svg+xml',
  status: 'complete',
  previewable: true,
  thumbnailUrl: './dispatch-label.svg',
};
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

function demo(initial: FileUploadItem[], layout: 'list' | 'tiles', readOnly = false) {
  let viewer: HTMLDsFileUploadElement;
  let modal: HTMLDsModalElement;
  let sequence = 0;
  const select = (event: CustomEvent<FileUploadSelection>) => {
    const added = event.detail.files.map(
      ({ name, size, type }): FileUploadItem => ({
        id: 'local-' + ++sequence,
        name,
        size,
        type,
        status: 'queued',
      })
    );
    viewer.items = [...viewer.items, ...added];
  };
  const act = (event: CustomEvent<FileUploadAction>) => {
    const { action, id } = event.detail;
    if (action === 'preview') {
      modal.open = true;
      return;
    }
    if (action === 'remove') {
      viewer.items = viewer.items.filter(item => item.id !== id);
      return;
    }
    viewer.items = viewer.items.map(item =>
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
    viewer.items = viewer.items.map(item => {
      if (item.status === 'queued') return { ...item, status: 'uploading', progress: 35 };
      if (item.status === 'uploading') return { ...item, status: 'complete', progress: 100 };
      return item;
    });
  };
  return html` <div
    style="display:grid;gap:var(--dimension-space-150);max-width:var(--dimension-form-width-xl)"
  >
    <ds-file-upload
      label="Delivery documents"
      multiple
      accept=".pdf, image/*"
      max-files="6"
      max-file-size="5242880"
      layout=${layout}
      .readOnly=${readOnly}
      .items=${initial}
      ${ref(el => {
        viewer = el as HTMLDsFileUploadElement;
      })}
      @dsFileSelect=${select}
      @dsFileAction=${act}
    ></ds-file-upload>
    ${readOnly
      ? null
      : html`
          <ds-text variant="text-body-small" color="secondary"
            >This demo keeps files local. Advance once to start queued files and again to finish
            them.</ds-text
          >
          <ds-button-unfilled label="Advance transfers" @dsClick=${advance}></ds-button-unfilled>
        `}
    <ds-modal
      heading="Dispatch label"
      ${ref(el => {
        modal = el as HTMLDsModalElement;
      })}
    >
      <img
        style="width:100%"
        src="./dispatch-label.svg"
        alt="Northline shipment NF-78041 for Riverport Terminal, bay C14"
      />
    </ds-modal>
  </div>`;
}

export const SelectAndUpload: Story = { render: () => demo([], 'list') };
export const TransferStates: Story = {
  render: () =>
    demo(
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
export const Tiles: Story = { render: () => demo([label, manifest, receipt], 'tiles') };
export const ReadOnly: Story = { render: () => demo([label], 'list', true) };
export const Disabled: Story = {
  render: () =>
    html`<ds-file-upload label="Supporting documents" disabled .items=${[label]}></ds-file-upload>`,
};
