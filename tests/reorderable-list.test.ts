import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dropIndex,
  edgeSpeed,
  proposeMove,
} from '../src/wc/components/ReorderableList/reorder-model';

test('moves preserve caller objects and order, rejecting boundaries and no-ops', () => {
  const items = Object.freeze(['a', 'b', 'c'].map(id => Object.freeze({ id, label: id })));
  for (const [from, to] of [
    [0, -1],
    [3, 1],
    [1, 1],
    [0, 3],
  ]) {
    assert.equal(proposeMove(items, from, to), undefined);
  }
  const moved = proposeMove(items, 2, 0)!;
  assert.deepEqual(moved, {
    id: 'c',
    fromIndex: 2,
    toIndex: 0,
    items: [items[2], items[0], items[1]],
  });
  assert.equal(moved.items[0], items[2]);
  assert.deepEqual(proposeMove(moved.items, 0, 2)?.items, items);
});

test('insertion follows the other midpoints across uneven heights and gaps', () => {
  const rows = [
    { top: 0, height: 60 },
    { top: 70, height: 160 },
    { top: 240, height: 40 },
  ];
  assert.deepEqual(
    [-50, 149, 150, 259, 500].map(y => dropIndex(rows, 0, y)),
    [0, 0, 1, 1, 2]
  );
  assert.deepEqual(
    [29, 30, 149, 150, 900].map(y => dropIndex(rows, 2, y)),
    [0, 1, 1, 2, 2]
  );
});

test('edge scrolling is bounded, directional and leaves a neutral centre', () => {
  assert.deepEqual(
    [-30, 20, 30, 60, 90, 130].map(y => edgeSpeed(20, 100, y, 40)),
    [-1, -1, -0.5, 0, 0.5, 1]
  );
  assert.equal(edgeSpeed(10, 40, 25, 500), 0);
  assert.equal(edgeSpeed(40, 40, 25, 500), 0);
});
