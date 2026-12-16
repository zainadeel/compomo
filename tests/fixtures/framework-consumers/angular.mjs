import '@ds-mo/tokens/css';
import '@angular/compiler';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { createUploadOwner } from './upload.mjs';
import { DsReorderableList } from '@ds-mo/ui/angular/ds-reorderable-list';
import { images, slides } from './gallery.mjs';
import { documents, pdf } from './documents.mjs';
import { DsCarousel } from '@ds-mo/ui/angular/ds-carousel';
import { DsGallery } from '@ds-mo/ui/angular/ds-gallery';
import { DsDocumentViewer } from '@ds-mo/ui/angular/ds-document-viewer';
import { DsFileUpload } from '@ds-mo/ui/angular/ds-file-upload';
import { DsImagePanZoom } from '@ds-mo/ui/angular/ds-image-pan-zoom';
import { DsMonthPicker } from '@ds-mo/ui/angular/ds-month-picker';
import { DsInput } from '@ds-mo/ui/angular/ds-input';
import { DsSelect } from '@ds-mo/ui/angular/ds-select';
import { DsShellApp } from '@ds-mo/ui/angular/ds-shell-app';
import { DsSlider } from '@ds-mo/ui/angular/ds-slider';
import { NumericValueAccessor, SelectValueAccessor, TextValueAccessor } from '@ds-mo/ui/angular';

class Consumer {
  stops = signal([
    { id: 'a', label: 'Pickup' },
    { id: 'b', label: 'Deliver' },
  ]);
  period = new FormControl('2026-01');
  images = images;
  slides = slides;
  viewing = signal(false);
  image = signal('dock');
  documents = documents;
  pdf = pdf;
  selected = signal('scan');
  files = signal([]);
  upload = createUploadOwner(items => this.files.set(items));
  zoom = 1;
  mounted = signal(true);
  options = signal([{ value: 'one', label: 'First option' }]);
  form = new FormGroup({
    text: new FormControl('initial', Validators.required),
    numeric: new FormControl(12.5),
    range: new FormControl([20, 75]),
    selection: new FormControl('one'),
    blur: new FormControl('initial', { updateOn: 'blur' }),
    submit: new FormControl('initial', { updateOn: 'submit' }),
  });
  constructor() {
    window.consumer = this;
  }
  snapshot() {
    return Object.fromEntries(
      Object.entries(this.form.controls).map(([key, control]) => [
        key,
        {
          value: control.value,
          dirty: control.dirty,
          touched: control.touched,
          disabled: control.disabled,
          valid: control.valid,
        },
      ])
    );
  }
}
Component({
  selector: 'consumer-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DsShellApp,
    ReactiveFormsModule,
    DsFileUpload,
    DsDocumentViewer,
    DsCarousel,
    DsGallery,
    DsReorderableList,
    DsImagePanZoom,
    DsMonthPicker,
    DsInput,
    DsSelect,
    DsSlider,
    TextValueAccessor,
    NumericValueAccessor,
    SelectValueAccessor,
  ],
  template: `
    <ds-shell-app id="shell" composition="slotted" style="height:700px">
    <form id="owner" [formGroup]="form">
      @if (mounted()) {
        <ds-input id="text" ariaLabel="Name" name="name" formControlName="text" />
        <ds-input id="numeric" ariaLabel="Amount" type="number" formControlName="numeric" />
        <ds-slider id="range" ariaLabel="Range" formControlName="range" />
        <ds-select id="selection" ariaLabel="Choice" [options]="options()" formControlName="selection" />
        <ds-input id="blur" ariaLabel="On blur" formControlName="blur" />
        <ds-input id="submit" ariaLabel="On submit" formControlName="submit" />
      }
      <button type="submit">Submit</button>
    </form>
    <ds-input id="external" name="external" form="owner" value="external value" />
    <button id="after">After</button>
    <ds-image-pan-zoom src="/scan.svg" alt="Packing slip" (dsViewChange)="zoom = $event.detail.zoom" />
    <ds-file-upload [multiple]="true" accept=".pdf" [items]="files()" (dsFileSelect)="upload.select($event)" (dsFileAction)="upload.action($event)" />
    <ds-reorderable-list [items]="stops()" (dsListReorder)="stops.set($event.detail.items)">
      <input slot="a" aria-label="Stop note" />
      <span slot="b">Deliver</span>
    </ds-reorderable-list>
    <ds-document-viewer [files]="documents" [pdf]="pdf" [selectedId]="selected()" (dsDocumentSelect)="selected.set($event.detail)" />
    <button (click)="viewing.set(true)">Inspect delivery</button>
    <ds-carousel [items]="slides" label="Checklist" presentation="single" (dsCarouselChange)="currentSlide = $event.detail.activeId">
      <input slot="dock" aria-label="Dock note" />
      <input slot="seal" aria-label="Seal note" />
    </ds-carousel>
    <ds-month-picker [formControl]="period" ariaLabel="Reporting period" />
    <output id="period">{{period.value}}</output>
    <ds-gallery [items]="images" [open]="viewing()" [selectedId]="image()" (dsGallerySelect)="image.set($event.detail)" (dsGalleryClose)="viewing.set(false)" />
    </ds-shell-app>`,
})(Consumer);
await bootstrapApplication(Consumer);
document.documentElement.dataset.ready = 'true';
