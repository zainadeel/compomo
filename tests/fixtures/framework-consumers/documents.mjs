// The application serves the matching PDF.js modules, independently of the UI tarball.
const moduleUrl = '/pdf.mjs';
export const pdf = {
  load: () => import(moduleUrl),
  createWorker: () => new Worker('/pdf.worker.mjs', { type: 'module' }),
};
export const documents = [
  {
    id: 'scan',
    name: 'Scan.svg',
    src: '/scan.svg',
    type: 'image/svg+xml',
    alt: 'Dispatch receipt',
  },
  { id: 'bill', name: 'Manifest.pdf', src: '/manifest.pdf', type: 'application/pdf' },
];
