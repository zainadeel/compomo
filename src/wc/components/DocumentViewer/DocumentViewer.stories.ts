import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import '../../../../dist/components/ds-document-viewer.js';
import '../../../../dist/components/ds-file-upload.js';
import '../../../../dist/components/ds-text.js';
import type { DocumentViewerFile, DocumentPdfOptions } from './document-model';
import type { FileUploadSelection, FileUploadAction } from '../FileUpload/file-upload-model';

export default {
  title: 'Media/DocumentViewer',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Select a document, inspect images or page through a PDF. The application controls selection, access and original downloads. Set open to false when hiding a mounted viewer. PDF support uses a lazy PDF.js 6 module and a fresh matching worker for each session. See the framework integration guide for deployment and resource requirements.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const pdf: DocumentPdfOptions = {
  load: () => import('pdfjs-dist/legacy/build/pdf.mjs'),
  createWorker: () => new Worker(workerUrl, { type: 'module' }),
};
const manifest = {
  id: 'manifest',
  name: 'Freight manifest.pdf',
  type: 'application/pdf',
  src: './manifest.pdf',
};
const label = {
  id: 'label',
  name: 'Dispatch label.svg',
  type: 'image/svg+xml',
  src: './dispatch-label.svg',
  alt: 'Northline shipment NF-78041 for Riverport Terminal, bay C14',
};
const notes = { id: 'notes', name: 'Dispatch notes.txt', type: 'text/plain', src: './notes.txt' };

function select(event: CustomEvent<string>) {
  (event.currentTarget as HTMLDsDocumentViewerElement).selectedId = event.detail;
}
function review(files: DocumentViewerFile[]) {
  return html`<ds-document-viewer
    label="Shipment documents"
    .files=${files}
    .pdf=${pdf}
    @dsDocumentSelect=${select}
    allow-download
    @dsDocumentDownload=${(event: CustomEvent<string>) => {
      const file = files.find(item => item.id === event.detail);
      if (!file) return;
      const link = document.createElement('a');
      link.download = file.name;
      link.href = file.src;
      link.click();
    }}
  ></ds-document-viewer>`;
}

export const ShipmentDocuments: Story = { render: () => review([manifest, label]) };
export const ImageOnly: Story = {
  render: () => html`<ds-document-viewer .files=${[label]}></ds-document-viewer>`,
};
export const Empty: Story = { render: () => review([]) };
export const Unsupported: Story = { render: () => review([notes, manifest]) };
export const Failed: Story = {
  render: () => review([{ ...manifest, src: './dispatch-label.svg' }, label]),
};

export const LocalPreview: Story = {
  render: () => {
    let viewer: HTMLDsDocumentViewerElement;
    let upload: HTMLDsFileUploadElement;
    let sequence = 0;
    const urls = new Map<string, string>();
    const add = (event: CustomEvent<FileUploadSelection>) => {
      const files = event.detail.files.map(file => {
        const id = String(++sequence);
        const src = URL.createObjectURL(file);
        urls.set(id, src);
        return { id, name: file.name, type: file.type, size: file.size, src };
      });
      upload.items = [
        ...upload.items,
        ...files.map(file => ({ ...file, status: 'queued' as const })),
      ];
      viewer.files = [...viewer.files, ...files];
      if (files.length) viewer.selectedId = files[0].id;
    };
    const act = (event: CustomEvent<FileUploadAction>) => {
      const { id, action } = event.detail;
      if (action !== 'remove') return;
      upload.items = upload.items.filter(item => item.id !== id);
      viewer.files = viewer.files.filter(item => item.id !== id);
      if (viewer.selectedId === id) viewer.selectedId = viewer.files[0]?.id;
      const url = urls.get(id);
      if (url) URL.revokeObjectURL(url);
      urls.delete(id);
    };
    return html`<div style="display:grid;gap:var(--dimension-space-150)">
      <ds-text variant="text-body-small"
        >Choose a PDF, JPEG or PNG to preview locally. Files stay on this device.</ds-text
      >
      <ds-file-upload
        ${ref(el => {
          upload = el as HTMLDsFileUploadElement;
        })}
        multiple
        accept="application/pdf,image/jpeg,image/png"
        @dsFileSelect=${add}
        @dsFileAction=${act}
      ></ds-file-upload>
      <ds-document-viewer
        ${ref(el => {
          if (el) viewer = el as HTMLDsDocumentViewerElement;
          else {
            for (const url of urls.values()) URL.revokeObjectURL(url);
            urls.clear();
          }
        })}
        .pdf=${pdf}
        @dsDocumentSelect=${select}
      ></ds-document-viewer>
    </div>`;
  },
};
