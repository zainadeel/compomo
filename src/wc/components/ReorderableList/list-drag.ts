import { dropIndex, edgeSpeed } from './reorder-model';

function scrollParent(list: HTMLElement) {
  const doc = list.ownerDocument;
  let node: Element | null = list;
  while (node) {
    if (
      node.scrollHeight > node.clientHeight &&
      /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)
    )
      return node;
    node = node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as ShadowRoot).host;
  }
  return doc.scrollingElement!;
}

/** A captured pointer session owns the translation and its frame loop. */
export function startListDrag(
  event: PointerEvent,
  list: HTMLElement,
  from: number,
  preview: (index: number) => void,
  finish: (dragged: boolean, destination?: number) => void
) {
  const handle = event.currentTarget as HTMLButtonElement;
  const { pointerId, clientY: start } = event;
  const doc = list.ownerDocument;
  const view = doc.defaultView!;
  const rows = Array.from(list.children);
  const surface = rows[from].firstElementChild as HTMLElement;
  const offset = start - rows[from].getBoundingClientRect().top;
  const parent = scrollParent(list);
  let y = start;
  let frame = 0;
  let dragging = false;
  let previous = 0;
  let stopped = false;

  function viewportBounds() {
    if (parent === doc.scrollingElement) return { top: 0, bottom: view.innerHeight };
    const top = parent.getBoundingClientRect().top + parent.clientTop;
    return { top: Math.max(0, top), bottom: Math.min(view.innerHeight, top + parent.clientHeight) };
  }

  function position({ top: startEdge, bottom: endEdge } = viewportBounds()) {
    const pointer = Math.max(startEdge, Math.min(y, endEdge));
    const bounds = list.getBoundingClientRect();
    const rects = rows.map(row => row.getBoundingClientRect());
    const source = rects[from];
    const top = Math.max(bounds.top, Math.min(pointer - offset, bounds.bottom - source.height));
    surface.style.translate = '0 ' + (top - source.top) + 'px';
    return dropIndex(rects, from, pointer);
  }

  function tick(now: number) {
    if (stopped) return;
    const viewport = viewportBounds();
    const speed = edgeSpeed(
      viewport.top,
      viewport.bottom,
      y,
      rows[from].getBoundingClientRect().height
    );
    const elapsed = Math.min(32, now - previous);
    previous = now;
    if (speed) {
      parent.scrollBy({ top: speed * elapsed, behavior: 'instant' });
    }
    preview(position(viewport));
    frame = view.requestAnimationFrame(tick);
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    y = e.clientY;
    if (dragging || Math.abs(y - start) < 4) return;
    dragging = true;
    previous = view.performance.now();
    preview(position());
    frame = view.requestAnimationFrame(tick);
  }

  function stop(destination?: number) {
    if (stopped) return;
    stopped = true;
    view.cancelAnimationFrame(frame);
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', lost);
    handle.removeEventListener('lostpointercapture', lost);
    doc.removeEventListener('keydown', escape, true);
    view.removeEventListener('blur', cancel);
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    surface.style.removeProperty('translate');
    finish(dragging, destination);
  }

  function up(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    y = e.clientY;
    stop(dragging ? position() : from);
  }
  function cancel() {
    stop();
  }
  function lost(e: PointerEvent) {
    if (e.pointerId === pointerId) cancel();
  }
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  }

  handle.setPointerCapture(pointerId);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', lost);
  handle.addEventListener('lostpointercapture', lost);
  doc.addEventListener('keydown', escape, true);
  view.addEventListener('blur', cancel);
  return cancel;
}
