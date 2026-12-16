export interface DocumentViewerFile {
  /** Unique, stable application ID. */
  id: string;
  name: string;
  /** MIME type, for example application/pdf or image/jpeg. */
  type: string;
  /** Relative, HTTP(S) or application-owned blob URL. */
  src: string;
  /** Describe the evidence in an image. Defaults to the filename. */
  alt?: string;
}

/** Supplied by the application so image-only consumers need no PDF dependency. */
export interface DocumentPdfOptions {
  /** Dynamically import the PDF.js 6 module. */
  load: () => Promise<unknown>;
  /** Return a new dedicated module worker from the same PDF.js build. The viewer terminates it. */
  createWorker: () => Worker;
  /** Base URL for the matching cmaps, standard_fonts, iccs and wasm directories. */
  assetsUrl?: string;
}

export interface DocumentView {
  id: string;
  status: 'loading' | 'ready' | 'unsupported' | 'error';
  /** One-based PDF page. Images have one page. */
  page: number;
  /** Zero until the file metadata is available. */
  pageCount: number;
  /** Multiple of fitted size. */
  zoom: number;
  /** Clockwise degrees relative to the original orientation. */
  rotation: number;
}

export function documentKind(type: string) {
  const mime = type.split(';')[0].trim().toLowerCase();
  if (mime === 'application/pdf') return 'pdf';
  if (/^image\/(avif|bmp|gif|jpeg|png|svg\+xml|webp)$/.test(mime)) return 'image';
  return 'unsupported';
}

export function documentTypeLabel(type: string) {
  switch (documentKind(type)) {
    case 'pdf':
      return 'PDF';
    case 'image':
      return type.split('/')[1].split(/[+;]/)[0].trim().toUpperCase();
    default:
      return 'Other';
  }
}

// Bound both backing-store area and individual dimensions on high-density screens.
export function rasterSize(width: number, height: number, density: number) {
  if (![width, height, density].every(n => Number.isFinite(n) && n > 0))
    throw new Error('Invalid page size');
  const ratio = Math.min(
    density,
    8192 / Math.max(width, height),
    Math.sqrt(12_000_000 / (width * height))
  );
  return {
    width: Math.max(1, Math.floor(width * ratio)),
    height: Math.max(1, Math.floor(height * ratio)),
  };
}
