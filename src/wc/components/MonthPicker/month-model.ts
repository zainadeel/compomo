import { isIsoCalendarDate } from '../../utils/date-filter-value';
import { shiftCalendarMonth } from '../Calendar/calendar-grid';

export type MonthSelectionMode = 'single' | 'range';

export function isMonth(value?: string): value is string {
  return !!value && isIsoCalendarDate(value + '-01');
}

export function monthBounds(min?: string, max?: string) {
  return { min: isMonth(min) ? min : '0001-01', max: isMonth(max) ? max : '9999-12' };
}

type Bounds = ReturnType<typeof monthBounds>;

export function clampMonth(month: string, { min, max }: Bounds) {
  return month < min ? min : month > max ? max : month;
}

export function monthRange(start: string, end = '') {
  return end && end < start ? 'range:' + end + '/' + start : 'range:' + start + '/' + end;
}

export interface MonthSelection {
  start?: string;
  end?: string;
  submission: string | null;
  error?: 'badInput' | 'rangeUnderflow' | 'rangeOverflow' | 'valueMissing' | 'customError';
}

/** Keep non-submittable input in the owner's value for correction and form restoration. */
export function monthSelection(
  value: string,
  mode: MonthSelectionMode,
  bounds: Bounds,
  required: boolean
): MonthSelection {
  if (!value) return required ? { submission: null, error: 'valueMissing' } : { submission: '' };
  const range = mode === 'range';
  const pair =
    range && /^range:[0-9]{4}-[0-9]{2}\/([0-9]{4}-[0-9]{2})?$/.test(value)
      ? value.slice(6).split('/')
      : [];
  let start = range ? pair[0] : value;
  let end = range ? pair[1] : value;
  if (!isMonth(start) || (end && !isMonth(end))) return { submission: null, error: 'badInput' };
  if (end && end < start) [start, end] = [end, start];
  if (start < bounds.min) return { submission: null, error: 'rangeUnderflow' };
  if ((end || start) > bounds.max) return { submission: null, error: 'rangeOverflow' };
  if (!end) return { start, submission: null, error: 'customError' };
  return { start, end, submission: range ? monthRange(start, end) : start };
}

export const columns = 3;

export function monthTarget(month: string, key: string, bounds: Bounds) {
  const column = (Number(month.slice(5)) - 1) % columns;
  const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
    Home: -column,
    End: columns - 1 - column,
    PageUp: -12,
    PageDown: 12,
  };
  if (typeof offsets[key] !== 'number') return;
  const offset = offsets[key];
  return clampMonth(
    shiftCalendarMonth(month, offset) || (offset < 0 ? bounds.min : bounds.max),
    bounds
  );
}

export function monthLabels(locale: string) {
  const formatter = (month: 'short' | 'long', year?: 'numeric') => {
    const options: Intl.DateTimeFormatOptions = {
      calendar: 'gregory',
      timeZone: 'UTC',
      month,
      year,
    };
    try {
      return new Intl.DateTimeFormat(locale, options);
    } catch {
      return new Intl.DateTimeFormat('en-US', options);
    }
  };
  const short = formatter('short');
  const full = formatter('long', 'numeric');
  const summary = formatter('short', 'numeric');
  // Only the label formatters need a Date. Values and comparisons stay month-only.
  const format = (value: string, f: Intl.DateTimeFormat) =>
    f.format(new Date(value + '-01T00:00:00Z'));
  return {
    short: (value: string) => format(value, short),
    full: (value: string) => format(value, full),
    summary: (value: string) => format(value, summary),
  };
}
