import { apiUpload, gatewayRequest } from './apiClient';

/**
 * File Upload (FR-CMP-019): checks and uploads picked files to the component's upload target.
 *
 * uploadTarget:
 *   { "kind": "rest", "method": "POST", "path": "/uploads", "field": "file" }      multipart/form-data to the API
 *   { "kind": "gateway", "operationId": "files.upload",
 *     "contentParam": "Content", "nameParam": "FileName", "typeParam": "ContentType" }   base64 text to a registered operation
 *
 * A picked file is { name, size, mimeType, uri? (Android), file? (browser File) }.
 * The component's value is the list of files with { name, size, mimeType, status: 'uploading'|'done'|'error', result?, error? }.
 */

/** "image/*", "application/pdf" or ".pdf" style patterns. An empty list allows everything. */
export function typeAllowed(file, allowedTypes) {
  const list = Array.isArray(allowedTypes) ? allowedTypes.filter(Boolean) : [];
  if (list.length === 0) return true;
  const mime = String(file.mimeType || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  return list.some((pattern) => {
    const p = String(pattern).toLowerCase().trim();
    if (p.startsWith('.')) return name.endsWith(p);
    if (p.endsWith('/*')) return mime.startsWith(p.slice(0, -1));
    return mime === p;
  });
}

/** Problem with a picked file before upload, or null. */
export function checkFile(file, { allowedTypes, maxSizeMb }) {
  if (!typeAllowed(file, allowedTypes)) return `${file.name}: this file type is not allowed.`;
  if (maxSizeMb && file.size > maxSizeMb * 1024 * 1024) return `${file.name} is larger than ${maxSizeMb} MB.`;
  return null;
}

/** Reads a picked file as base64 text (no data: prefix). */
async function readBase64(file) {
  const blob = file.file || (await (await fetch(file.uri)).blob());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(blob);
  });
}

const defaultTransport = {
  async rest(target, file) {
    const form = new FormData();
    if (file.file) form.append(target.field || 'file', file.file, file.name);
    else form.append(target.field || 'file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' });
    return apiUpload(target.method || 'POST', target.path, form);
  },
  async gateway(target, file) {
    const parameters = { [target.contentParam || 'Content']: await readBase64(file) };
    if (target.nameParam) parameters[target.nameParam] = file.name;
    if (target.typeParam) parameters[target.typeParam] = file.mimeType || 'application/octet-stream';
    const response = await gatewayRequest(target.operationId, parameters);
    const first = response && response.resultSets && response.resultSets[0];
    return first && first.rows && first.rows.length ? first.rows[0] : null;
  },
};

let transport = defaultTransport;

/** The Studio browser preview routes uploads through its own server; apps never call this. */
export function setUploadTransport(next) {
  transport = next || defaultTransport;
}

/** Uploads one file and resolves to the server's result. */
export async function uploadFile(target, file) {
  if (!target || (target.kind !== 'rest' && target.kind !== 'gateway')) throw new Error('The upload target is not set.');
  return target.kind === 'gateway' ? transport.gateway(target, file) : transport.rest(target, file);
}

/**
 * Adds picked files to the current value and uploads them one by one.
 * Calls setValue(list) as each file changes state, onUploaded({ file, result }) and onError({ file, message }).
 */
export async function addAndUpload(picked, { value, maxFiles = 1, allowedTypes, maxSizeMb, uploadTarget, setValue, onUploaded, onError }) {
  let list = Array.isArray(value) ? value.filter((f) => f.status !== 'error') : [];
  const room = Math.max(0, maxFiles - list.length);
  const accepted = [];
  picked.forEach((file, index) => {
    const problem = index >= room ? `At most ${maxFiles} file${maxFiles === 1 ? '' : 's'}.` : checkFile(file, { allowedTypes, maxSizeMb });
    if (problem) {
      if (onError) onError({ file: { name: file.name, size: file.size, mimeType: file.mimeType }, message: problem });
    } else accepted.push(file);
  });
  if (maxFiles === 1 && accepted.length) list = [];
  const entries = accepted.map((file) => ({ name: file.name, size: file.size, mimeType: file.mimeType || null, status: 'uploading' }));
  list = [...list, ...entries];
  setValue(list);
  for (let i = 0; i < accepted.length; i += 1) {
    const entry = entries[i];
    let next;
    try {
      const result = await uploadFile(uploadTarget, accepted[i]);
      next = { ...entry, status: 'done', result: result === undefined ? null : result };
      if (onUploaded) onUploaded({ file: next, result: next.result });
    } catch (error) {
      next = { ...entry, status: 'error', error: error.message || 'Upload failed.' };
      if (onError) onError({ file: next, message: next.error });
    }
    list = list.map((f) => (f === entry ? next : f));
    setValue(list);
  }
  return list;
}
