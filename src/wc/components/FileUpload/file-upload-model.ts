export interface FileUploadItem {
  /** Unique, stable owner ID. Do not reuse it for another file. */
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  type?: string;
  status: 'queued' | 'uploading' | 'complete' | 'failed' | 'cancelled';
  /** Percent complete. Omit when the total is unknown. */
  progress?: number;
  error?: string;
  /** The caller owns this URL, including revocation of any blob URL. */
  thumbnailUrl?: string;
  /** The owner can open a preview for this item. */
  previewable?: boolean;
}

export interface FileUploadAction {
  id: string;
  action: 'preview' | 'cancel' | 'retry' | 'remove';
}

export interface FileUploadSelection {
  files: File[];
  rejected: {
    file: File;
    reason: 'type' | 'size' | 'duplicate' | 'count';
    message: string;
  }[];
}

interface SelectionRules {
  items: readonly FileUploadItem[];
  multiple: boolean;
  accept: string;
  maxFiles?: number;
  maxFileSize?: number;
}

function limit(value?: number) {
  return value === undefined || !Number.isFinite(value) ? Infinity : Math.max(0, Math.floor(value));
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + (bytes === 1 ? ' byte' : ' bytes');
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = bytes / 1024;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return Number(size.toFixed(1)) + ' ' + units[i];
}

function fileLimit(rules: SelectionRules) {
  const count = limit(rules.maxFiles);
  return rules.multiple ? count : Math.min(1, count);
}

function patternsFor(accept: string) {
  return accept
    .toLowerCase()
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
}

export function typeLabel(type: string) {
  switch (type) {
    case 'image/*':
      return 'images';
    case 'video/*':
      return 'videos';
    case 'audio/*':
      return 'audio';
    case 'application/pdf':
      return 'PDF';
    case 'image/svg+xml':
      return 'SVG';
    case 'text/plain':
      return 'Plain text';
    case '':
      return 'Unknown type';
    default: {
      if (type.startsWith('.')) return type.slice(1).toUpperCase();
      if (type.startsWith('image/')) return type.slice(6).toUpperCase();
      return type;
    }
  }
}

function allowedTypes(patterns: string[]) {
  const labels = new Set(patterns.map(typeLabel));
  return Array.from(labels).join(', ');
}

export function selectionHint(rules: SelectionRules) {
  const count = fileLimit(rules);
  const size = limit(rules.maxFileSize);
  const hints = [allowedTypes(patternsFor(rules.accept)) || 'Any file type'];
  if (Number.isFinite(size)) hints.push(fileSize(size) + ' per file');
  if (Number.isFinite(count)) hints.push('Up to ' + count + (count === 1 ? ' file' : ' files'));
  return hints.join(' · ');
}

function accepts(file: File, pattern: string) {
  if (pattern.startsWith('.')) return file.name.toLowerCase().endsWith(pattern);
  const type = file.type.toLowerCase();
  if (pattern.endsWith('/*')) return type.startsWith(pattern.slice(0, -1));
  return type === pattern;
}

function fingerprint(file: Pick<File, 'name' | 'size'>) {
  return file.size + ':' + file.name;
}

/** Preserve input order. Only valid, distinct files consume the remaining capacity. */
export function selectFiles(files: readonly File[], rules: SelectionRules): FileUploadSelection {
  const patterns = patternsFor(rules.accept);
  const seen = new Set(rules.items.map(fingerprint));
  const count = fileLimit(rules);
  const size = limit(rules.maxFileSize);
  const result: FileUploadSelection = { files: [], rejected: [] };
  for (const file of files) {
    const key = fingerprint(file);
    if (patterns.length && !patterns.some(pattern => accepts(file, pattern))) {
      result.rejected.push({
        file,
        reason: 'type',
        message: 'Choose a supported file type (' + allowedTypes(patterns) + ').',
      });
    } else if (file.size > size) {
      result.rejected.push({
        file,
        reason: 'size',
        message: 'Choose a file no larger than ' + fileSize(size) + '.',
      });
    } else if (seen.has(key)) {
      result.rejected.push({
        file,
        reason: 'duplicate',
        message: 'A file with this name and size is already listed.',
      });
    } else if (rules.items.length + result.files.length >= count) {
      result.rejected.push({
        file,
        reason: 'count',
        message: count === 0 ? 'No files can be added.' : 'Remove a file before adding another.',
      });
    } else {
      seen.add(key);
      result.files.push(file);
    }
  }
  return result;
}

export function fileActions(item: FileUploadItem, readOnly: boolean) {
  const actions: FileUploadAction['action'][] = [];
  if (item.previewable) actions.push('preview');
  if (!readOnly) {
    if (item.status === 'failed' || item.status === 'cancelled') actions.push('retry');
    if (item.status === 'queued' || item.status === 'uploading') actions.push('cancel');
    actions.push('remove');
  }
  return actions;
}

export function statusText(item: FileUploadItem) {
  switch (item.status) {
    case 'queued':
      return 'Queued';
    case 'uploading':
      return 'Uploading';
    case 'complete':
      return 'Uploaded';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return item.error ? 'Upload failed. ' + item.error : 'Upload failed.';
  }
}

/** Progress updates deliberately leave the live region untouched. */
export function describeChanges(items: FileUploadItem[], previous: FileUploadItem[]) {
  const remaining = new Map(previous.map(item => [item.id, item]));
  const messages: string[] = [];
  for (const item of items) {
    const before = remaining.get(item.id);
    if (!before || statusText(before) !== statusText(item)) {
      messages.push(item.name + ' — ' + statusText(item));
    }
    remaining.delete(item.id);
  }
  for (const item of remaining.values()) messages.push(item.name + ' removed');
  return messages.join('. ');
}
