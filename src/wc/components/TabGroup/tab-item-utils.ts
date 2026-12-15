export interface TabItemDivider {
  type: 'divider';
}

export interface TabItemTab {
  id: string;
  label: string;
  /** Disables the tab (same meaning as control `isInactive`). */
  isInactive?: boolean;
  /** id of the tabpanel this tab controls */
  panelId?: string;
  /** Show a notification dot (brand) on the tab — no count, matching panel-nav. */
  dot?: boolean;
}

export type TabItem = TabItemTab | TabItemDivider;

export type TabGroupItemVariant = 'label' | 'icon' | 'icon-label';

export interface TabGroupItemLabel extends TabItemTab {
  variant?: 'label';
  icon?: never;
}

export interface TabGroupItemIcon extends TabItemTab {
  variant: 'icon';
  icon: string;
}

export interface TabGroupItemIconLabel extends TabItemTab {
  variant: 'icon-label';
  icon: string;
}

export type TabGroupItem =
  | TabGroupItemLabel
  | TabGroupItemIcon
  | TabGroupItemIconLabel
  | TabItemDivider;

export function isTabDivider(item: TabItem): item is TabItemDivider {
  return 'type' in item && item.type === 'divider';
}

/** Tab entries that participate in selection, keyboard nav, and URL matching. */
export function getSelectableTabs(tabs: TabItem[]): TabItemTab[] {
  return tabs.filter((t): t is TabItemTab => !isTabDivider(t));
}

/** Tab ids come from consumers and can contain CSS selector punctuation. */
export function findTabElement(list: HTMLElement | null, id: string): HTMLElement | null {
  return list?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`) ?? null;
}
