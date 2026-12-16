import '@ds-mo/tokens/css';
import { createElement as h, createRef, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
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
  DsModal,
  DsButtonFilled,
  DsShellApp,
} from '@ds-mo/ui/react';

const inputRef = createRef();
const state = { events: [], inputRef };
function Consumer() {
  const [stops, setStops] = useState([
    { id: 'a', label: 'Pickup' },
    { id: 'b', label: 'Deliver' },
  ]);
  const [viewing, setViewing] = useState(false);
  const [image, setImage] = useState('dock');
  const [selected, setSelected] = useState('scan');
  const [files, setFiles] = useState([]);
  const [upload] = useState(() => createUploadOwner(setFiles));
  state.upload = upload;
  const [period, setPeriod] = useState('2026-01');
  const [value, setValue] = useState('initial');
  const [mounted, setMounted] = useState(true);
  const [open, setOpen] = useState(false);
  Object.assign(state, { setValue, setMounted, setOpen });
  return h(
    DsShellApp,
    { id: 'shell', composition: 'slotted', style: { height: '700px' } },
    h(
      'main',
      null,
      mounted &&
        h(DsInput, {
          id: 'text',
          ariaLabel: 'Name',
          value,
          ref: inputRef,
          onDsChange: event => {
            state.events.push(event.detail);
            setValue(event.detail);
          },
        }),
      h(DsButtonFilled, { id: 'open', label: 'Open review', onClick: () => setOpen(true) }),
      h(
        DsModal,
        { heading: 'Review', open, onDsClose: () => setOpen(false) },
        h('p', null, 'Review the changes.')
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
        items: files,
        onDsFileSelect: upload.select,
        onDsFileAction: upload.action,
      }),
      h(
        DsReorderableList,
        { items: stops, onDsListReorder: event => setStops(event.detail.items) },
        h('input', { slot: 'a', 'aria-label': 'Stop note' }),
        h('span', { slot: 'b' }, 'Deliver')
      ),
      h(DsDocumentViewer, {
        files: documents,
        pdf,
        selectedId: selected,
        onDsDocumentSelect: event => setSelected(event.detail),
      }),
      h('button', { onClick: () => setViewing(true) }, 'Inspect delivery'),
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
        h('input', { slot: 'dock', 'aria-label': 'Dock note' }),
        h('input', { slot: 'seal', 'aria-label': 'Seal note' })
      ),
      h(DsMonthPicker, {
        ariaLabel: 'Reporting period',
        value: period,
        onDsChange: event => setPeriod(event.detail),
      }),
      h('output', { id: 'period' }, period),
      h(DsGallery, {
        items: images,
        open: viewing,
        selectedId: image,
        onDsGallerySelect: event => setImage(event.detail),
        onDsGalleryClose: () => setViewing(false),
      }),
      h('output', { id: 'value' }, value)
    )
  );
}
const root = createRoot(document.querySelector('consumer-root'));
root.render(h(StrictMode, null, h(Consumer)));
window.consumer = state;
document.documentElement.dataset.ready = 'true';
