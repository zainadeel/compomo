export type ImageViewAction =
  | 'zoom-in'
  | 'zoom-out'
  | 'rotate'
  | 'reset'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down';

export const imageCommands: Record<ImageViewAction, [string, string]> = {
  'zoom-out': ['Zoom out', 'Minus'],
  'zoom-in': ['Zoom in', 'Plus'],
  rotate: ['Rotate counterclockwise', 'Rotate'],
  reset: ['Reset view', 'FitToScreen'],
  'pan-left': ['Pan left', 'ArrowLeft'],
  'pan-right': ['Pan right', 'ArrowRight'],
  'pan-up': ['Pan up', 'ArrowUp'],
  'pan-down': ['Pan down', 'ArrowDown'],
};

export interface ImageView {
  status: 'loading' | 'ready' | 'error';
  /** Multiple of the fitted size, not the natural image size. */
  zoom: number;
  /** Clockwise degrees. */
  rotation: number;
  /** Image center relative to viewport center in CSS pixels. */
  x: number;
  y: number;
  /** Available commands for a consumer-provided toolbar. */
  actions: ImageViewAction[];
}

export interface Size {
  width: number;
  height: number;
}

const levels = [1, 1.5, 2, 3, 4, 6, 8];

export function initialView(status: ImageView['status']): ImageView {
  return { status, zoom: 1, rotation: 0, x: 0, y: 0, actions: [] };
}

export function layout(image: Size, frame: Size, view: ImageView) {
  const sideways = view.rotation % 180 !== 0;
  const width = sideways ? image.height : image.width;
  const height = sideways ? image.width : image.height;
  // Resolve the fitted box first. Scaling the ratio before the dimensions can
  // leave a fractional pan step at an otherwise exact viewport edge.
  const w = Math.min(frame.width, (frame.height * width) / height) * view.zoom;
  const h = Math.min(frame.height, (frame.width * height) / width) * view.zoom;
  return {
    width: sideways ? h : w,
    height: sideways ? w : h,
    maxX: Math.max(0, (w - frame.width) / 2),
    maxY: Math.max(0, (h - frame.height) / 2),
  };
}

export function updateView(
  image: Size,
  frame: Size,
  current: ImageView,
  action?: ImageViewAction | { dx: number; dy: number }
): ImageView {
  if (current.status !== 'ready') return current;
  if (!frame.width || !frame.height) return { ...current, actions: [] };
  let { zoom, rotation, x, y } = current;
  const level = levels.indexOf(zoom);
  switch (action) {
    case 'reset':
      zoom = 1;
      rotation = 0;
      x = 0;
      y = 0;
      break;
    case 'rotate':
      rotation = (rotation + 270) % 360;
      x = 0;
      y = 0;
      break;
    case 'zoom-in':
      zoom = levels[level + 1] ?? zoom;
      break;
    case 'zoom-out':
      zoom = levels[level - 1] ?? zoom;
      break;
    // Pan directions describe which part of the image to reveal.
    case 'pan-right':
      x -= frame.width / 4;
      break;
    case 'pan-left':
      x += frame.width / 4;
      break;
    case 'pan-down':
      y -= frame.height / 4;
      break;
    case 'pan-up':
      y += frame.height / 4;
      break;
    default:
      if (action && typeof action === 'object') {
        x += action.dx;
        y += action.dy;
      }
  }

  const next: ImageView = { status: 'ready', zoom, rotation, x, y, actions: ['rotate'] };
  const { maxX, maxY } = layout(image, frame, next);
  // Zoom around the current center. Keep a letterboxed axis centered.
  const ratio = zoom / current.zoom;
  next.x = Math.max(-maxX, Math.min(maxX, x * ratio));
  next.y = Math.max(-maxY, Math.min(maxY, y * ratio));
  if (zoom < levels[levels.length - 1]) next.actions.push('zoom-in');
  if (zoom > 1) next.actions.push('zoom-out');
  if (zoom > 1 || rotation) next.actions.push('reset');
  if (next.x < maxX) next.actions.push('pan-left');
  if (next.x > -maxX) next.actions.push('pan-right');
  if (next.y < maxY) next.actions.push('pan-up');
  if (next.y > -maxY) next.actions.push('pan-down');
  return next;
}
