import assert from 'node:assert/strict';
import test from 'node:test';
import {
  selectFiles,
  describeChanges,
  fileActions,
  selectionHint,
  type FileUploadItem,
} from '../src/wc/components/FileUpload/file-upload-model';

const stored: FileUploadItem = Object.freeze({
  id: 'a',
  name: 'Existing.pdf',
  size: 5,
  status: 'complete',
});
const rules = {
  accept: ' .PDF, image/*, text/plain ',
  multiple: true,
  maxFiles: 3,
  maxFileSize: 5,
  items: Object.freeze([stored]),
};
const file = (name: string, type = '', size = 5) =>
  new File([new Uint8Array(size)], name, { type });

test('valid files consume capacity in input order, including exact count and byte limits', () => {
  const first = file('one.PdF');
  const second = file('two', 'image/png');
  const batch = Object.freeze([
    file('existing.tmp'),
    file('Existing.pdf'),
    file('huge.pdf', '', 6),
    first,
    file('one.PdF'),
    second,
    file('third', 'text/plain'),
  ]);
  const result = selectFiles(batch, rules);
  assert.deepEqual(result.files, [first, second]);
  assert.deepEqual(
    result.rejected.map(r => r.reason),
    ['type', 'duplicate', 'size', 'duplicate', 'count']
  );
  assert.equal(result.rejected[0].file, batch[0]);
  assert.equal(selectionHint(rules), 'PDF, images, Plain text · 5 bytes per file · Up to 3 files');
});

test('single selection accepts the first valid file and requires removal before replacement', () => {
  const single = { ...rules, multiple: false, items: [] };
  const result = selectFiles([file('bad'), file('ok.pdf'), file('next.pdf')], single);
  assert.deepEqual(
    result.files.map(f => f.name),
    ['ok.pdf']
  );
  assert.deepEqual(
    result.rejected.map(r => r.reason),
    ['type', 'count']
  );
  assert.equal(
    selectFiles([file('new.pdf')], { ...rules, multiple: false }).rejected[0].reason,
    'count'
  );
  assert.equal(
    selectFiles([file('new.pdf')], { ...single, maxFiles: 0 }).rejected[0].reason,
    'count'
  );
});

test('accept matches extensions and declared types independently without sniffing unknown content', () => {
  const batch = [
    file('not.pdf.exe'),
    file('new.jpg'),
    file('no-type'),
    file('readme', 'text/plain'),
    file('notes', 'text/html'),
    file('photo', 'image/webp'),
    file('blank.PDF', '', 0),
  ];
  const result = selectFiles(batch, { ...rules, maxFiles: undefined, items: [] });
  assert.deepEqual(
    result.files.map(f => f.name),
    ['readme', 'photo', 'blank.PDF']
  );
  assert.equal(
    selectFiles(batch, { ...rules, maxFiles: undefined, accept: '' }).files.length,
    batch.length
  );
  assert.equal(
    selectFiles([file('Existing.pdf', '', 4), file('existing.pdf')], rules).files.length,
    2
  );
});

test('announcements follow IDs and state changes only, including removal and actionable failures', () => {
  const pending: FileUploadItem = { ...stored, id: 'b', status: 'uploading', progress: 1 };
  assert.equal(describeChanges([{ ...pending, progress: 52 }, stored], [stored, pending]), '');
  assert.equal(describeChanges([stored], [stored, pending]), 'Existing.pdf removed');
  const failed: FileUploadItem = { ...pending, status: 'failed', error: 'Try again.' };
  assert.match(describeChanges([failed], [pending]), /Try again/);
});

test('editable files always offer removal, with retry or preview only when applicable', () => {
  for (const status of ['queued', 'uploading', 'failed', 'cancelled'] as const) {
    const item = { ...stored, status, previewable: true };
    const actions =
      status === 'queued' || status === 'uploading' ? ['remove'] : ['retry', 'remove'];
    assert.deepEqual(fileActions(item, false), actions);
    assert.deepEqual(fileActions(item, true), []);
  }
  assert.deepEqual(fileActions(stored, false), ['remove']);
  assert.deepEqual(fileActions(stored, true), []);
  const complete = { ...stored, previewable: true };
  assert.deepEqual(fileActions(complete, false), ['preview', 'remove']);
  assert.deepEqual(fileActions(complete, true), ['preview']);
});
