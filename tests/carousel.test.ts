import { strict as assert } from 'node:assert';
import test from 'node:test';
import { positionAt, stepOffset, samePosition } from '../src/wc/components/Carousel/carousel-model';

const slides = [
  { id: 'a', start: 0, width: 90 },
  { id: 'b', start: 100, width: 125 },
  { id: 'c', start: 235, width: 70 },
  { id: 'd', start: 315, width: 80 },
];

test('steps between measured starts and a shared end without wrapping', () => {
  assert.equal(stepOffset(slides, 0, 195, -1), 0);
  assert.equal(stepOffset(slides, 0, 195, 1), 100);
  assert.equal(stepOffset(slides, 99.6, 195, 1), 195);
  assert.equal(stepOffset(slides, 195, 195, 1), 195);
  assert.equal(stepOffset(slides, 195, 195, -1), 100);
  assert.equal(stepOffset(slides, 100.3, 195, -1), 0);
});
test('reports partial intersections but prefers a fully visible requested item', () => {
  const end = positionAt(slides, 194.7, 200, 195);
  assert.deepEqual(end, {
    activeId: 'c',
    visibleIds: ['b', 'c', 'd'],
    fullyVisibleIds: ['c', 'd'],
    canPrevious: true,
    canNext: false,
  });
  assert.ok(samePosition(end, positionAt(slides, 195, 200, 195, 'b')));
  const explicit = positionAt(slides, 195, 200, 195, 'd');
  assert.equal(explicit.activeId, 'd');
  assert.ok(!samePosition(explicit, end));
});
test('ignores subpixel edge slivers, zero width and empty collections', () => {
  assert.deepEqual(positionAt(slides, 0.3, 100, 295).visibleIds, ['a']);
  assert.deepEqual(positionAt([{ id: 'pending', start: 0, width: 0 }], 0, 400, 0).visibleIds, []);
  assert.deepEqual(positionAt([], 0, 400, 0), {
    activeId: undefined,
    visibleIds: [],
    fullyVisibleIds: [],
    canPrevious: false,
    canNext: false,
  });
});
