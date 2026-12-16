export interface CarouselItem {
  /** Unique, stable, non-empty name of this item's slot. */
  id: string;
  /** Accessible description of the item, without a position. */
  label: string;
}

export interface CarouselPosition {
  /** Requested item when revealed, otherwise the first fully visible item. */
  activeId?: string;
  /** Items intersecting the viewport, including partially exposed edges. */
  visibleIds: string[];
  /** Items shown in full, used for the position indicator. */
  fullyVisibleIds: string[];
  canPrevious: boolean;
  canNext: boolean;
}

export interface CarouselChange extends CarouselPosition {
  source: 'layout' | 'external' | 'scroll' | 'previous' | 'next';
}

export interface SlideBounds {
  id: string;
  start: number;
  width: number;
}

// offsetLeft and clientWidth are rounded while scrollLeft can be fractional.
const tolerance = 1;

export function positionAt(
  slides: SlideBounds[],
  left: number,
  width: number,
  max: number,
  preferred?: string
): CarouselPosition {
  const visible = slides.filter(
    s => s.width > 0 && s.start + s.width > left + tolerance && s.start < left + width - tolerance
  );
  const full = visible.filter(
    s => s.start >= left - tolerance && s.start + s.width <= left + width + tolerance
  );
  const active = full.find(s => s.id === preferred) ?? full[0] ?? visible[0];
  return {
    activeId: active?.id,
    visibleIds: visible.map(s => s.id),
    fullyVisibleIds: full.map(s => s.id),
    canPrevious: left > tolerance,
    canNext: max - left > tolerance,
  };
}

/** Advance one measured snap point. Several trailing slides can share the end stop. */
export function stepOffset(slides: SlideBounds[], left: number, max: number, step: -1 | 1) {
  if (step === 1) {
    const next = slides.find(s => s.start > left + tolerance);
    return Math.min(next?.start ?? max, max);
  }
  for (let i = slides.length - 1; i >= 0; i--)
    if (slides[i].start < left - tolerance) return slides[i].start;
  return 0;
}

function sameIds(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export function samePosition(a: CarouselPosition, b: CarouselPosition) {
  return (
    a.activeId === b.activeId &&
    a.canPrevious === b.canPrevious &&
    a.canNext === b.canNext &&
    sameIds(a.visibleIds, b.visibleIds) &&
    sameIds(a.fullyVisibleIds, b.fullyVisibleIds)
  );
}
