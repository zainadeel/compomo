import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../../../dist/components/ds-gallery.js';
import '../../../../dist/components/ds-file-upload.js';
import '../../../../dist/components/ds-button-unfilled.js';
import type { GalleryImage, GalleryRequest } from './gallery-model';
import type { FileUploadAction, FileUploadSelection } from '../FileUpload/file-upload-model';

export default {
  title: 'Media/Gallery',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      story: { inline: false, height: '480px' },
      description: {
        component:
          'Open a requested image in a fullscreen dialog. The application accepts navigation and dismissal by updating selectedId and open. Focus the image to use arrow keys or swipe at fit. Zoom in to pan. Rotation affects the view until an application saves it and supplies a new source. Applications own confirmation, downloads, permissions, and URL cleanup.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const label: GalleryImage = {
  id: 'label',
  title: 'Dispatch label',
  src: './dispatch-label.svg',
  alt: 'Riverport Terminal, bay C14. Eight pallets, shipment NF-78041.',
};
const seal: GalleryImage = {
  id: 'seal',
  title: 'Seal verification',
  src: './seal-tag.svg',
  alt: 'Verify security seal 026491 before unloading shipment NF-78041.',
};

function select(event: CustomEvent<string>) {
  (event.currentTarget as HTMLDsGalleryElement).selectedId = event.detail;
}
function close(event: CustomEvent) {
  (event.currentTarget as HTMLDsGalleryElement).open = false;
}

// The demo owner saves a new local copy only when explicitly requested.
// Gallery itself never rewrites the source or owns an object URL.
async function rotatedCopy(src: string, degrees: number) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement('canvas');
  const sideways = degrees % 180 !== 0;
  canvas.width = sideways ? image.naturalHeight : image.naturalWidth;
  canvas.height = sideways ? image.naturalWidth : image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject()))
  );
}

function review(items: GalleryImage[]) {
  let gallery: HTMLDsGalleryElement;
  const release = (src: string) => {
    if (src.startsWith('blob:')) URL.revokeObjectURL(src);
  };
  const clear = () => gallery?.items?.forEach(item => release(item.src));
  const show = () => {
    clear();
    gallery.items = items;
    gallery.selectedId = items[0]?.id;
    gallery.open = true;
  };
  const act = async (event: CustomEvent<GalleryRequest>) => {
    const request = event.detail;
    const item = gallery.items.find(entry => entry.id === request.id);
    if (!item) return;
    if (request.action === 'remove') {
      // Simulate removing a reference from the local collection only.
      gallery.items = gallery.items.filter(entry => entry.id !== item.id);
      gallery.selectedId = gallery.items[0]?.id;
      release(item.src);
    } else if (request.action === 'download') {
      const link = document.createElement('a');
      link.href = item.src;
      link.download = item.title + (item.src.startsWith('blob:') ? '.png' : '.svg');
      link.click();
    } else {
      const saving: GalleryImage = { ...item, busy: 'save-rotation', error: undefined };
      gallery.items = gallery.items.map(entry => (entry === item ? saving : entry));
      try {
        const blob = await rotatedCopy(item.src, request.rotation);
        if (!gallery?.isConnected || !gallery.items.includes(saving)) return;
        const src = URL.createObjectURL(blob);
        gallery.items = gallery.items.map(entry =>
          entry === saving ? { ...item, src, error: undefined } : entry
        );
        release(item.src);
      } catch {
        if (gallery?.isConnected)
          gallery.items = gallery.items.map(entry =>
            entry === saving ? { ...item, error: 'Could not save the rotated copy.' } : entry
          );
      }
    }
  };
  return html`<ds-button-unfilled label="Review images" @dsClick=${show}></ds-button-unfilled>
    <ds-gallery
      ${ref(el => {
        if (!el) clear();
        gallery = el as HTMLDsGalleryElement;
      })}
      open
      .items=${items}
      @dsGallerySelect=${select}
      @dsGalleryClose=${close}
      @dsGalleryAction=${act}
    ></ds-gallery>`;
}

const actions: GalleryImage['actions'] = ['download', 'save-rotation', 'remove'];
export const ShipmentReview: Story = {
  render: () =>
    review([
      { ...label, actions },
      { ...seal, actions },
    ]),
};
export const ReadOnly: Story = { render: () => review([seal, label]) };
export const Empty: Story = { render: () => review([]) };
export const Unavailable: Story = { render: () => review([{ ...label, src: '' }, seal]) };
export const Removing: Story = { render: () => review([{ ...seal, actions, busy: 'remove' }]) };
export const Rejected: Story = {
  render: () =>
    review([{ ...label, actions, error: 'Removal failed. This label is required for delivery.' }]),
};

export const LocalImages: Story = {
  render: () => {
    let upload: HTMLDsFileUploadElement;
    let gallery: HTMLDsGalleryElement;
    let sequence = 0;
    const urls = new Map<string, string>();
    const add = (event: CustomEvent<FileUploadSelection>) => {
      const files = event.detail.files.map(file => {
        const id = String(++sequence);
        const src = URL.createObjectURL(file);
        urls.set(id, src);
        return {
          id,
          src,
          name: file.name,
          title: file.name,
          alt: file.name,
          type: file.type,
          size: file.size,
        };
      });
      upload.items = [
        ...upload.items,
        ...files.map(file => ({
          ...file,
          thumbnailUrl: file.src,
          status: 'complete' as const,
          previewable: true,
        })),
      ];
      gallery.items = [...gallery.items, ...files];
    };
    const act = (event: CustomEvent<FileUploadAction>) => {
      const { id, action } = event.detail;
      if (action === 'preview') {
        gallery.selectedId = id;
        gallery.open = true;
      }
      if (action !== 'remove') return;
      upload.items = upload.items.filter(item => item.id !== id);
      gallery.items = gallery.items.filter(item => item.id !== id);
      const url = urls.get(id);
      if (url) URL.revokeObjectURL(url);
      urls.delete(id);
    };
    return html`<div style="padding:var(--dimension-space-200)">
      <ds-file-upload
        ${ref(el => {
          upload = el as HTMLDsFileUploadElement;
        })}
        label="Delivery images (simulated upload, files stay on this device)"
        multiple
        accept="image/jpeg,image/png,image/svg+xml"
        @dsFileSelect=${add}
        @dsFileAction=${act}
      ></ds-file-upload>
      <ds-gallery
        ${ref(el => {
          if (el) gallery = el as HTMLDsGalleryElement;
          else {
            for (const url of urls.values()) URL.revokeObjectURL(url);
            urls.clear();
          }
        })}
        @dsGallerySelect=${select}
        @dsGalleryClose=${close}
      ></ds-gallery>
    </div>`;
  },
};
