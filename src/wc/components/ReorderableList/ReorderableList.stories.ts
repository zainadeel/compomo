import type { Meta, StoryObj } from '@storybook/web-components';
import { html } from 'lit';
import '../../../../dist/components/ds-reorderable-list.js';
import '../../../../dist/components/ds-text.js';
import '../../../../dist/components/ds-input.js';
import '../../../../dist/components/ds-select.js';
import '../../../../dist/components/ds-checkbox.js';
import type { ListReorderDetail } from './reorder-model';

export default {
  title: 'Forms/ReorderableList',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Keep one mounted content root per item with a slot name matching its stable ID. Reorder only the descriptors. Accept dsListReorder by assigning detail.items or ignore it to reject the request. The app owns edits, validation, persistence and adding or removing rows. Drag a handle, activate it to choose and confirm a position, or use Alt + Arrow Up or Down for a single step. Escape cancels a pending move. Replacing the array during a move cancels it.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const stops = [
  { id: 'pickup', label: 'Riverport terminal' },
  { id: 'inspection', label: 'Northline depot' },
  { id: 'delivery', label: 'Bayview distribution centre' },
];
function accept(event: CustomEvent<ListReorderDetail>) {
  (event.currentTarget as HTMLDsReorderableListElement).items = event.detail.items;
}
export const EditableStops: Story = {
  render: () =>
    html` <div
      style="display:grid;gap:var(--dimension-space-150);max-width:var(--dimension-form-width-lg)"
    >
      <ds-text variant="text-body-medium" emphasis>Route stops</ds-text>
      <ds-reorderable-list label="Route stops" .items=${stops} @dsListReorder=${accept}>
        <div slot="pickup" style="display:grid;gap:var(--dimension-space-100)">
          <ds-text variant="text-body-medium" emphasis>Riverport terminal</ds-text>
          <ds-input
            aria-label="Pickup instructions"
            value="Collect the manifest at gate 3"
          ></ds-input>
        </div>
        <div slot="inspection" style="display:grid;gap:var(--dimension-space-100)">
          <ds-text variant="text-body-medium" emphasis>Northline depot</ds-text>
          <ds-select
            aria-label="Inspection type"
            value="trailer"
            .options=${[
              { label: 'Trailer inspection', value: 'trailer' },
              { label: 'Vehicle inspection', value: 'vehicle' },
            ]}
          ></ds-select>
          <ds-checkbox label="Include inspection photos" checked></ds-checkbox>
        </div>
        <div slot="delivery" style="display:grid;gap:var(--dimension-space-050)">
          <ds-text variant="text-body-medium" emphasis>Bayview distribution centre</ds-text>
          <ds-text variant="text-body-small" color="secondary"
            >Unload at bay 14 · Signature required</ds-text
          >
        </div>
      </ds-reorderable-list>
      <ds-text variant="text-body-small" color="secondary"
        >Drag a handle or activate it to choose a position. Your edits stay with each stop.</ds-text
      >
    </div>`,
};

function rows(mode: 'editable' | 'readOnly' | 'disabled' | 'reject') {
  return html`<ds-reorderable-list
    label="Route stops"
    .items=${stops}
    .readOnly=${mode === 'readOnly'}
    ?disabled=${mode === 'disabled'}
    @dsListReorder=${mode === 'reject' ? undefined : accept}
  >
    ${stops.map(
      stop => html`<ds-text slot=${stop.id} variant="text-body-medium">${stop.label}</ds-text>`
    )}
  </ds-reorderable-list>`;
}
export const CompactRows: Story = { render: () => rows('editable') };
export const OwnerRejectsMove: Story = { render: () => rows('reject') };
export const ReadOnly: Story = { render: () => rows('readOnly') };
export const Disabled: Story = { render: () => rows('disabled') };
