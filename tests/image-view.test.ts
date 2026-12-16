import assert from 'node:assert/strict';
import test from 'node:test';
import { initialView, layout, updateView } from '../src/wc/components/ImagePanZoom/image-view';

const frame = { width: 480, height: 320 };
const landscape = { width: 2400, height: 1200 };

test('all orientations fit at 100% with no residual pan', () => {
  for (const image of [landscape, { width: 1200, height: 2400 }, { width: 3001, height: 3001 }]) {
    let view = updateView(image, frame, initialView('ready'));
    for (const rotation of [0, 270, 180, 90]) {
      assert.equal(view.rotation, rotation);
      const { width, height, maxX, maxY } = layout(image, frame, view);
      const [w, h] = rotation % 180 ? [height, width] : [width, height];
      assert.ok(w <= frame.width && h <= frame.height);
      assert.ok(w === frame.width || h === frame.height);
      assert.equal(maxX, 0);
      assert.equal(maxY, 0);
      assert.ok(!view.actions.some(a => a.startsWith('pan')));
      view = updateView(image, frame, view, 'rotate');
    }
    assert.equal(view.rotation, 0);
    assert.ok(!view.actions.includes('reset'));
  }
});

test('a quarter-frame step reaches the exact edge, just like dragging beyond it', () => {
  const zoomed = updateView(landscape, frame, initialView('ready'), 'zoom-in');
  const edge = updateView(landscape, frame, zoomed, 'pan-right');
  assert.equal(edge.x, -120);
  assert.ok(!edge.actions.includes('pan-right'));
  assert.deepEqual(updateView(landscape, frame, zoomed, { dx: -900, dy: 0 }), edge);
  const closer = updateView(landscape, frame, edge, 'zoom-in');
  assert.equal(closer.x, -160);
  const rotated = updateView(landscape, frame, closer, 'rotate');
  assert.equal(rotated.x, 0);
  assert.ok(!rotated.actions.includes('pan-right'));
  assert.ok(rotated.actions.includes('pan-down'));
  const bottom = updateView(landscape, frame, rotated, { dx: 800, dy: -500 });
  assert.equal(bottom.y, -160);
  assert.equal(bottom.x, 0);
  assert.ok(!bottom.actions.includes('pan-down'));
  assert.deepEqual(
    updateView(landscape, frame, bottom, 'reset'),
    updateView(landscape, frame, initialView('ready'))
  );
});

test('no commands while unavailable or hidden, and remeasure on return', () => {
  for (const status of ['loading', 'error'] as const) {
    const view = initialView(status);
    assert.deepEqual(updateView(landscape, frame, view, 'zoom-in'), view);
  }
  const zoomed = updateView(landscape, frame, initialView('ready'), 'zoom-in');
  const hidden = updateView(landscape, { width: 0, height: 0 }, zoomed);
  assert.deepEqual(hidden.actions, []);
  assert.deepEqual(updateView(landscape, frame, hidden), zoomed);
});
