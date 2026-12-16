import '@ds-mo/tokens/css';
import { createApp, h, ref } from 'vue';
import { images, slides } from './gallery.mjs';
import { documents, pdf } from './documents.mjs';
import { createUploadOwner } from './upload.mjs';
import {
  DsFileUpload,
  DsDocumentViewer,
  DsCarousel,
  DsGallery,
  DsReorderableList,
  DsImagePanZoom,
  DsMonthPicker,
  DsInput,
  DsSwitch,
  DsModal,
  DsButtonFilled,
  DsShellApp,
} from '@ds-mo/ui/vue';

const period = ref('2026-01');
const value = ref('initial');
const checked = ref(false);
const mounted = ref(true);
const open = ref(false);
const stops = ref([
  { id: 'a', label: 'Pickup' },
  { id: 'b', label: 'Deliver' },
]);
const viewing = ref(false);
const image = ref('dock');
const selected = ref('scan');
const files = ref([]);
const upload = createUploadOwner(items => {
  files.value = items;
});
const state = {
  upload,
  events: [],
  setValue: next => {
    value.value = next;
  },
  setMounted: next => {
    mounted.value = next;
  },
};
createApp({
  setup() {
    return () =>
      h(DsShellApp, { id: 'shell', composition: 'slotted', style: { height: '700px' } }, () =>
        h('main', null, [
          mounted.value &&
            h(DsInput, {
              id: 'text',
              ariaLabel: 'Name',
              modelValue: value.value,
              'onUpdate:modelValue': next => {
                value.value = next;
              },
              onDsChange: event => state.events.push(event.detail),
            }),
          h(DsSwitch, {
            id: 'switch',
            'aria-label': 'Enabled',
            modelValue: checked.value,
            'onUpdate:modelValue': next => {
              checked.value = next;
            },
          }),
          h(DsButtonFilled, {
            id: 'open',
            label: 'Open review',
            onClick: () => {
              open.value = true;
            },
          }),
          h(
            DsModal,
            {
              heading: 'Review',
              open: open.value,
              onDsClose: () => {
                open.value = false;
              },
            },
            () => h('p', null, 'Review the changes.')
          ),
          h(DsImagePanZoom, {
            src: '/scan.svg',
            alt: 'Packing slip',
            onDsViewChange: event => {
              state.zoom = event.detail.zoom;
            },
          }),
          h(DsFileUpload, {
            multiple: true,
            accept: '.pdf',
            items: files.value,
            onDsFileSelect: upload.select,
            onDsFileAction: upload.action,
          }),
          h(
            DsReorderableList,
            {
              items: stops.value,
              onDsListReorder: event => {
                stops.value = event.detail.items;
              },
            },
            () => [
              h('input', { slot: 'a', 'aria-label': 'Stop note' }),
              h('span', { slot: 'b' }, 'Deliver'),
            ]
          ),
          h(DsDocumentViewer, {
            files: documents,
            pdf,
            selectedId: selected.value,
            onDsDocumentSelect: event => {
              selected.value = event.detail;
            },
          }),
          h(
            'button',
            {
              onClick: () => {
                viewing.value = true;
              },
            },
            'Inspect delivery'
          ),
          h(
            DsCarousel,
            {
              items: slides,
              label: 'Checklist',
              presentation: 'single',
              onDsCarouselChange: event => {
                state.currentSlide = event.detail.activeId;
              },
            },
            () => [
              h('input', { slot: 'dock', 'aria-label': 'Dock note' }),
              h('input', { slot: 'seal', 'aria-label': 'Seal note' }),
            ]
          ),
          h(DsMonthPicker, {
            ariaLabel: 'Reporting period',
            modelValue: period.value,
            'onUpdate:modelValue': next => {
              period.value = next;
            },
          }),
          h('output', { id: 'period' }, period.value),
          h(DsGallery, {
            items: images,
            open: viewing.value,
            selectedId: image.value,
            onDsGallerySelect: event => {
              image.value = event.detail;
            },
            onDsGalleryClose: () => {
              viewing.value = false;
            },
          }),
          h('output', { id: 'value' }, value.value),
          h('output', { id: 'checked' }, String(checked.value)),
        ])
      );
  },
}).mount('consumer-root');
window.consumer = state;
document.documentElement.dataset.ready = 'true';
