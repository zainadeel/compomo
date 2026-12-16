export type GalleryAction = 'download' | 'save-rotation' | 'remove';

export interface GalleryImage {
  /** Unique, stable application identifier. */
  id: string;
  title: string;
  alt: string;
  /** Relative, HTTP(S) or application-owned blob URL. */
  src: string;
  /** Omit for inspection only. */
  actions?: readonly GalleryAction[];
  /** Lock file actions while retaining inspection and navigation. */
  disabled?: boolean;
  /** Application operation in progress on this image. */
  busy?: GalleryAction;
  /** Feedback belonging to this image, cleared by the application. */
  error?: string;
}

export type GalleryRequest =
  | { id: string; action: 'download' | 'remove' }
  | { id: string; action: 'save-rotation'; rotation: number };

/** Missing or omitted selections fall back to the first remaining item. */
export function galleryIndex(items: readonly GalleryImage[], selectedId?: string) {
  if (!items.length) return -1;
  return Math.max(
    0,
    items.findIndex(item => item.id === selectedId)
  );
}

/** Ignore jitter, predominantly vertical gestures and slow drags. */
export function swipeStep(dx: number, dy: number, duration: number) {
  if (duration > 600 || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 2) return 0;
  return dx < 0 ? 1 : -1;
}
