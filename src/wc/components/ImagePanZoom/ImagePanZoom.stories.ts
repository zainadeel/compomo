import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../../../dist/components/ds-image-pan-zoom.js';
import '../../../../dist/components/ds-button-unfilled.js';
import '../../../../dist/components/ds-modal.js';
import '../../../../dist/components/ds-text.js';
import type { ImageView, ImageViewAction } from './image-view';

const src = './dispatch-label.svg';
const alt =
  'Northline shipment NF-78041 for Riverport Terminal, bay C14. Seal 026491, eight pallets.';
export default {
  title: 'Media/ImagePanZoom',
  tags: ['autodocs'],
  args: { src, alt },
} satisfies Meta;
type Story = StoryObj;

export const Inline: Story = {
  render: args => html`
    <div style="display:grid;gap:var(--dimension-space-100)">
      <ds-text as="p" variant="text-body-medium">Check the seal number before unloading.</ds-text>
      <ds-image-pan-zoom src=${args.src} alt=${args.alt}></ds-image-pan-zoom>
      <ds-text as="p" variant="text-body-small" color="secondary">
        Focus the image and use + or − to zoom, arrows to pan, R to rotate and 0 to reset. Zoom is
        relative to the fitted image. Pinch zoom and wheel scrolling belong to the browser.
      </ds-text>
    </div>
  `,
};

export const InDialog: Story = {
  render: () => {
    let modal: HTMLDsModalElement;
    return html`
      <ds-button-unfilled
        label="Inspect shipment"
        @dsClick=${() => {
          modal.open = true;
        }}
      ></ds-button-unfilled>
      <ds-modal
        heading="Shipment NF-78041"
        modal-width="lg"
        ${ref(element => {
          modal = element as HTMLDsModalElement;
        })}
      >
        <ds-image-pan-zoom src=${src} alt=${alt}></ds-image-pan-zoom>
      </ds-modal>
    `;
  },
};

export const ExternalControls: Story = {
  render: () => {
    let viewer: HTMLDsImagePanZoomElement;
    let controls: HTMLElement;
    const commands: [ImageViewAction, string][] = [
      ['zoom-out', 'Zoom out'],
      ['zoom-in', 'Zoom in'],
      ['rotate', 'Rotate counterclockwise'],
      ['reset', 'Reset'],
      ['pan-left', 'Pan left'],
      ['pan-right', 'Pan right'],
      ['pan-up', 'Pan up'],
      ['pan-down', 'Pan down'],
    ];
    const sync = (event: CustomEvent<ImageView>) => {
      const view = event.detail;
      controls.querySelector('output')!.textContent =
        view.status === 'ready' ? Math.round(view.zoom * 100) + '%' : view.status;
      controls.querySelectorAll('ds-button-unfilled').forEach((button, index) => {
        button.isInactive = !view.actions.includes(commands[index][0]);
      });
    };
    return html`
      <div
        role="group"
        aria-label="Document controls"
        style="display:flex;align-items:center;gap:var(--dimension-space-050);flex-wrap:wrap;margin-bottom:var(--dimension-space-100)"
        ${ref(element => {
          controls = element as HTMLElement;
        })}
      >
        <ds-text as="span" variant="text-body-small"><output aria-live="off"></output></ds-text>
        ${commands.map(
          ([action, label]) =>
            html`<ds-button-unfilled
              size="sm"
              label=${label}
              is-inactive
              @dsClick=${() => viewer.applyAction(action)}
            ></ds-button-unfilled>`
        )}
      </div>
      <ds-image-pan-zoom
        hide-controls
        src=${src}
        alt=${alt}
        @dsViewChange=${sync}
        ${ref(element => {
          viewer = element as HTMLDsImagePanZoomElement;
        })}
      ></ds-image-pan-zoom>
    `;
  },
};

export const Unavailable: Story = {
  render: () => html`<ds-image-pan-zoom src="" alt="Shipment label NF-78041"></ds-image-pan-zoom>`,
};
