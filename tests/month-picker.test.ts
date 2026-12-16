import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  monthBounds,
  monthLabels,
  monthRange,
  monthSelection,
  monthTarget,
} from '../src/wc/components/MonthPicker/month-model';

const bounds = monthBounds('2025-10', '2027-03');
const parse = (value: string) => monthSelection(value, 'range', bounds, false);

test('incomplete and reversed month ranges have distinct form and display state', () => {
  assert.deepEqual(parse(''), { submission: '' });
  assert.deepEqual(parse('range:2026-01/'), {
    start: '2026-01',
    submission: null,
    error: 'customError',
  });
  assert.deepEqual(parse('range:2027-02/2025-11'), {
    start: '2025-11',
    end: '2027-02',
    submission: 'range:2025-11/2027-02',
  });
  assert.equal(parse(monthRange('2026-02', '2026-02')).submission, 'range:2026-02/2026-02');
  assert.equal(monthRange('2026-02', '2025-12'), 'range:2025-12/2026-02');
  assert.equal(monthSelection('', 'single', bounds, true).error, 'valueMissing');
});
test('rejects days, malformed and unavailable months without silently clamping values', () => {
  for (const bad of [
    '2026-01-01',
    '2026-13',
    '2026-00',
    '0000-01',
    '2026-1',
    ' 2026-01',
    'range:2026-01/',
  ])
    assert.equal(monthSelection(bad, 'single', bounds, false).error, 'badInput');
  for (const bad of [
    'range:/2026-02',
    'range:2026-12/2027-00',
    'range:2026-12',
    'range:2025-12/2026-01/',
    '2026-01',
  ])
    assert.equal(parse(bad).error, 'badInput');
  assert.equal(parse('range:2026-01/2025-09').error, 'rangeUnderflow');
  assert.equal(parse('range:2027-04/').error, 'rangeOverflow');
  assert.equal(parse('range:2025-10/2027-03').submission, 'range:2025-10/2027-03');
});
test('keyboard steps respect rows, year transitions and Gregorian boundaries', () => {
  for (const [key, expected] of Object.entries({
    ArrowLeft: '2025-12',
    ArrowDown: '2026-04',
    PageUp: '2025-10',
    PageDown: '2027-01',
    Home: '2026-01',
    End: '2026-03',
  }))
    assert.equal(monthTarget('2026-01', key, bounds), expected);
  assert.equal(monthTarget('0001-01', 'ArrowLeft', monthBounds()), '0001-01');
  assert.equal(monthTarget('9999-12', 'ArrowRight', monthBounds()), '9999-12');
  assert.equal(monthTarget('2026-12', 'ArrowRight', bounds), '2027-01');
  assert.equal(monthTarget('2026-12', 'Tab', bounds), undefined);
});
test('localized names use the requested Gregorian month even with a different default calendar', () => {
  assert.equal(monthLabels('fr-FR').full('2026-02'), 'février 2026');
  assert.equal(monthLabels('en-US-u-ca-buddhist').full('2026-01'), 'January 2026');
  assert.equal(monthLabels('bad_locale').full('2026-12'), 'December 2026');
});
