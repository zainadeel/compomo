import { strict as assert } from 'node:assert';
import test from 'node:test';
import { galleryIndex, swipeStep } from '../src/wc/components/Gallery/gallery-model';

test('selection follows IDs through reorder, removal, replacement and empty collections', () => {
  const a = { id: 'a', src: 'scan.jpg', title: 'First', alt: 'A' };
  const b = { ...a, id: 'b' };
  const pair = Object.freeze([a, b]);
  assert.equal(galleryIndex(pair, 'b'), 1);
  assert.equal(galleryIndex([b, a], 'b'), 0);
  assert.equal(galleryIndex([a], 'b'), 0);
  assert.equal(galleryIndex(pair), 0);
  assert.equal(galleryIndex([], 'a'), -1);
});

test('only deliberate horizontal swipes move the collection', () => {
  assert.equal(swipeStep(90, 10, 200), -1);
  assert.equal(swipeStep(-80, 20, 300), 1);
  assert.equal(swipeStep(-80, 50, 250), 0);
  assert.equal(swipeStep(14, 0, 120), 0);
  assert.equal(swipeStep(100, 0, 1000), 0);
});
