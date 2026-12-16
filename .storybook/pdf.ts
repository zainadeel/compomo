import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { DocumentPdfOptions } from '../src/wc/components/DocumentViewer/document-model';

export const pdf: DocumentPdfOptions = {
  load: () => import('pdfjs-dist/legacy/build/pdf.mjs'),
  createWorker: () => new Worker(workerUrl, { type: 'module' }),
};
