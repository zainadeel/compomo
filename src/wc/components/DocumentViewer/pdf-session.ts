import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFPageProxy,
  PDFWorker,
  TextLayer,
  RenderTask,
} from 'pdfjs-dist';
import { rasterSize, type DocumentPdfOptions } from './document-model';

type Library = typeof import('pdfjs-dist');
type Position = { page: number; rotation: number; zoom: number };

/** Owns the worker, loading task and one visible page for a single file. */
export class PdfSession {
  private library?: Library;
  private port?: Worker;
  private worker?: PDFWorker;
  private loading?: PDFDocumentLoadingTask;
  private pdf?: PDFDocumentProxy;
  private page?: PDFPageProxy;
  private render?: RenderTask;
  private text?: TextLayer;
  private position: Position = { page: 1, rotation: 0, zoom: 1 };
  private readonly observer: ResizeObserver;
  private revision = 0;
  private closed = false;
  private width = 0;
  private height = 0;

  constructor(
    private readonly viewport: HTMLElement,
    private readonly ready: (count: number) => void,
    private readonly failed: () => void
  ) {
    this.observer = new ResizeObserver(() => {
      if (
        this.closed ||
        (this.width === viewport.clientWidth && this.height === viewport.clientHeight)
      )
        return;
      this.width = viewport.clientWidth;
      this.height = viewport.clientHeight;
      this.show(this.position);
    });
    this.observer.observe(viewport);
  }

  async open(src: string, options: DocumentPdfOptions) {
    try {
      const library = (await options.load()) as Library;
      if (this.closed) return;
      this.library = library;
      this.port = options.createWorker();
      this.port.addEventListener('error', this.fail);
      this.worker = library.PDFWorker.create({ port: this.port });
      const base = options.assetsUrl
        ? new URL(options.assetsUrl.replace(/\/?$/, '/'), this.viewport.ownerDocument.baseURI)
        : undefined;
      this.loading = library.getDocument({
        url: src,
        worker: this.worker,
        disableAutoFetch: true,
        disableStream: true,
        useWasm: !!base,
        ...(base && {
          cMapUrl: new URL('cmaps/', base).href,
          standardFontDataUrl: new URL('standard_fonts/', base).href,
          iccUrl: new URL('iccs/', base).href,
          wasmUrl: new URL('wasm/', base).href,
        }),
      });
      const pdf = await this.loading.promise;
      if (this.closed) return;
      this.pdf = pdf;
      this.show(this.position);
    } catch {
      this.fail();
    }
  }

  private fail = () => {
    if (this.closed) return;
    this.dispose();
    this.failed();
  };

  private clear() {
    this.revision++;
    this.render?.cancel();
    this.render = undefined;
    this.text?.cancel();
    this.text = undefined;
    this.page?.cleanup();
    this.page = undefined;
    this.viewport.replaceChildren();
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.observer.disconnect();
    this.clear();
    const { port, worker, loading } = this;
    this.pdf = undefined;
    if (!port) return;
    port.removeEventListener('error', this.fail);
    // A worker that failed to initialize cannot acknowledge PDF.js teardown.
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      worker?.destroy();
      port.terminate();
    };
    if (!loading) {
      release();
      return;
    }
    const timeout = setTimeout(release, 1000);
    void loading
      .destroy()
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        release();
      });
  }

  show(position: Position) {
    if (this.closed) return;
    this.position = position;
    this.clear();
    const revision = this.revision;
    if (!this.pdf || !this.width || !this.height) return;
    this.viewport.scrollTo(0, 0);
    void this.paint(this.pdf, revision).catch(() => {
      if (revision === this.revision) this.fail();
    });
  }

  private async paint(pdf: PDFDocumentProxy, revision: number) {
    const { page: number, rotation, zoom } = this.position;
    const page = await pdf.getPage(number);
    if (revision !== this.revision) return;
    this.page = page;
    const angle = (page.rotate + rotation) % 360;
    const natural = page.getViewport({ scale: 1, rotation: angle });
    const scale = Math.min(this.width / natural.width, this.height / natural.height) * zoom;
    const viewport = page.getViewport({ scale, rotation: angle });
    const { width, height } = viewport;
    const doc = this.viewport.ownerDocument;
    const bitmap = rasterSize(width, height, doc.defaultView?.devicePixelRatio || 1);
    const sheet = doc.createElement('div');
    sheet.className = 'sheet';
    sheet.style.width = width + 'px';
    sheet.style.height = height + 'px';
    const canvas = doc.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const text = doc.createElement('div');
    text.className = 'page-text';
    sheet.append(canvas, text);
    const layer = new this.library!.TextLayer({
      container: text,
      textContentSource: page.streamTextContent(),
      viewport,
    });
    this.text = layer;
    text.style.setProperty('--total-scale-factor', String(scale * viewport.userUnit));
    text.style.width = (angle % 180 ? height : width) + 'px';
    text.style.height = (angle % 180 ? width : height) + 'px';
    const render = page.render({
      canvas,
      viewport,
      transform: [bitmap.width / width, 0, 0, bitmap.height / height, 0, 0],
    });
    this.render = render;
    await Promise.all([render.promise, layer.render()]);
    if (revision !== this.revision) return;
    this.render = undefined;
    this.text = undefined;
    this.viewport.replaceChildren(sheet);
    this.ready(pdf.numPages);
  }
}
