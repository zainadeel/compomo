export interface ReorderableListItem {
  /** Stable, unique, nonempty name of the slot for this row. */
  id: string;
  /** Human-readable name used for movement controls and announcements. */
  label: string;
}

export interface ListReorderDetail {
  id: string;
  fromIndex: number;
  toIndex: number;
  items: ReorderableListItem[];
}

export function proposeMove(
  items: readonly ReorderableListItem[],
  fromIndex: number,
  toIndex: number
): ListReorderDetail | undefined {
  if (!items[fromIndex] || !items[toIndex] || fromIndex === toIndex) return;
  const next = [...items];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return { id: item.id, fromIndex, toIndex, items: next };
}

// Count the other rows whose midpoint has been crossed. The source keeps
// its space throughout the drag, so measurements never include the preview.
export function dropIndex(
  rows: readonly Pick<DOMRect, 'top' | 'height'>[],
  from: number,
  y: number
) {
  return rows.reduce(
    (index, row, i) => index + Number(i !== from && y >= row.top + row.height / 2),
    0
  );
}

export function edgeSpeed(top: number, bottom: number, y: number, height: number) {
  const zone = Math.min(height / 2, (bottom - top) / 3);
  if (zone <= 0) return 0;
  const depth = Math.max(0, y - bottom + zone) - Math.max(0, top + zone - y);
  return Math.max(-1, Math.min(depth / zone, 1));
}
