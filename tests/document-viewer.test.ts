import assert from 'node:assert/strict';
import test from 'node:test';
import {
  documentKind,
  documentTypeLabel,
  rasterSize,
} from '../src/wc/components/DocumentViewer/document-model';

test('document type uses the normalized MIME type, independent of the filename', () => {
  assert.equal(documentKind(' Application/PDF;version=1.7'), 'pdf');
  assert.equal(documentKind('image/jpeg'), 'image');
  assert.equal(documentTypeLabel('image/svg+xml; charset=UTF-8'), 'SVG');
  assert.equal(documentTypeLabel(' image/webp '), 'WEBP');
  assert.equal(documentKind('image/unknown'), 'unsupported');
  assert.equal(documentKind('application/pdfx'), 'unsupported');
  assert.equal(documentTypeLabel(''), 'Other');
});

test('PDF page backing store respects density, area and per-axis limits', () => {
  assert.deepEqual(rasterSize(200, 300, 2), { width: 400, height: 600 });
  assert.deepEqual(rasterSize(10000, 1, 3), { width: 8192, height: 1 });
  const { width, height } = rasterSize(6000, 9000, 3);
  assert.ok(width * height <= 12_000_000);
  assert.ok(Math.abs(height - width * 1.5) < 2);
  for (const bad of [0, -1, NaN, Infinity])
    assert.throws(() => rasterSize(1, bad, 2), /Invalid page size/);
});
