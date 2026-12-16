import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../../../dist/components/ds-carousel.js';
import '../../../../dist/components/ds-gallery.js';
import '../../../../dist/components/ds-input.js';
import '../../../../dist/components/ds-tag.js';
import '../../../../dist/components/ds-text.js';
import type { GalleryImage } from '../Gallery/gallery-model';

export default {
  title: 'Media/Carousel',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Use a finite strip for related cards or thumbnails. Give each item a stable ID and one matching named slot. Replace the items array to update the order while keeping content mounted. The strip measures the widths of your content. In single mode each slide fills the viewport. Changing activeId reveals an item without locking navigation. dsCarouselChange reports the first fully visible item (or the requested item when revealed), both intersecting and fully visible IDs, and available directions when the position changes. The position counts whole cards when available. Use expandable only with passive media. The application opens and controls the viewer.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const stops = [
  {
    id: 'riverport',
    label: 'Riverport Terminal',
    time: '08:30',
    detail: 'Bay C14 · 8 pallets',
    pickup: true,
  },
  { id: 'delta', label: 'Delta Cold Storage', time: '09:45', detail: 'Dock 3 · 2 pallets' },
  { id: 'fraser', label: 'Fraser Distribution', time: '11:15', detail: 'Gate 4 · 4 pallets' },
  { id: 'pacific', label: 'Pacific Warehouse', time: '13:00', detail: 'Bay A2 · 2 pallets' },
];
function route(single = false) {
  return html`<ds-carousel
    label="Delivery route"
    .items=${stops}
    presentation=${single ? 'single' : 'strip'}
    style="max-width:calc(var(--dimension-size-800) * ${single ? 6 : 9})"
  >
    ${stops.map(
      stop =>
        html`<div
          slot=${stop.id}
          style="
       display:grid; gap:var(--dimension-space-150); padding:var(--dimension-space-200);
       width:${single ? '100%' : 'calc(var(--dimension-size-800) * 3.75)'};
       background:var(--color-background-primary);
       border:var(--dimension-stroke-width-012) solid var(--color-border-tertiary);
       border-radius:var(--ds-radius-card)"
        >
          <div
            style="display:flex; align-items:center; justify-content:space-between; gap:var(--dimension-space-100)"
          >
            <ds-tag
              size="sm"
              label=${stop.pickup ? 'Pickup' : 'Delivery'}
              intent=${stop.pickup ? 'brand' : 'neutral'}
              contrast="faint"
            ></ds-tag>
            <ds-text as="span" variant="text-body-small" emphasis>${stop.time}</ds-text>
          </div>
          <div style="display:grid;gap:var(--dimension-space-050)">
            <ds-text variant="text-body-medium" emphasis>${stop.label}</ds-text>
            <ds-text variant="text-body-small" color="secondary">${stop.detail}</ds-text>
          </div>
          ${single
            ? html`<ds-input
                aria-label=${'Notes for ' + stop.label}
                placeholder="Add a stop note"
              ></ds-input>`
            : ''}
        </div>`
    )}
  </ds-carousel>`;
}

export const DeliveryRoute: Story = { render: () => route() };
export const EditableStops: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Enter a note, move to the next stop and return. Each input keeps its draft.',
      },
    },
  },
  render: () => route(true),
};

const images: GalleryImage[] = [
  {
    id: 'dispatch',
    title: 'Dispatch label',
    src: './dispatch-label.svg',
    alt: 'Riverport Terminal, bay C14. Eight pallets, shipment NF-78041.',
  },
  {
    id: 'seal',
    title: 'Seal tag',
    src: './seal-tag.svg',
    alt: 'Security seal number 026491 for shipment NF-78041.',
  },
];

export const ShipmentEvidence: Story = {
  parameters: {
    docs: {
      story: { inline: false, height: '420px' },
      description: {
        story:
          'Select a thumbnail to inspect it in Gallery. The compact controls keep the range announcement available to assistive technology.',
      },
    },
  },
  render: () => {
    let viewer: HTMLDsGalleryElement;
    return html` <ds-carousel
        label="Shipment evidence"
        expandable
        .showPosition=${false}
        .items=${images.map(image => ({ id: image.id, label: image.title }))}
        @dsCarouselExpand=${(event: CustomEvent<string>) => {
          viewer.selectedId = event.detail;
          viewer.open = true;
        }}
        style="max-width:calc(var(--dimension-size-800) * 6)"
      >
        ${images.map(
          image =>
            html` <img
              slot=${image.id}
              src=${image.src}
              alt=${image.alt}
              style="display:block;width:calc(var(--dimension-size-800) * 3.5);height:calc(var(--dimension-size-800) * 3);object-fit:contain;background:var(--color-background-secondary);border:var(--dimension-stroke-width-012) solid var(--color-border-tertiary);border-radius:var(--ds-radius-card)"
            />`
        )}
      </ds-carousel>
      <ds-gallery
        ${ref(el => {
          if (el) viewer = el as HTMLDsGalleryElement;
        })}
        .items=${images}
        @dsGallerySelect=${(event: CustomEvent<string>) => {
          viewer.selectedId = event.detail;
        }}
        @dsGalleryClose=${() => {
          viewer.open = false;
        }}
      ></ds-gallery>`;
  },
};

export const Empty: Story = {
  render: () => html`<ds-carousel label="Delivery route"></ds-carousel>`,
};
export const OneStop: Story = {
  render: () =>
    html`<ds-carousel label="Delivery route" .items=${stops.slice(0, 1)}
      ><ds-text slot="riverport" variant="text-body-medium"
        >Riverport Terminal</ds-text
      ></ds-carousel
    >`,
};
