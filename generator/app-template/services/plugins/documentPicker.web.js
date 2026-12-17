/**
 * Document Picker in the Studio (Preview): the browser's file chooser.
 */
const ACCEPT = { pdf: 'application/pdf,.pdf', images: 'image/*', office: '.pdf,.doc,.docx,.xls,.xlsx', any: '' };

const choose = (accept, multiple) =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.multiple = multiple;
    let done = false;
    const finish = (files) => {
      if (!done) {
        done = true;
        resolve(files);
      }
    };
    input.addEventListener('change', () => finish([...(input.files || [])]));
    input.addEventListener('cancel', () => finish([]));
    input.click();
  });

const readBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new Error(`${file.name} could not be read.`));
    r.readAsDataURL(file);
  });

export async function pickDocument(inputs = {}) {
  const multiple = inputs.multiple === true;
  const files = await choose(ACCEPT[inputs.types] ?? ACCEPT.pdf, multiple);
  if (!files.length) return null;
  const maxMb = Math.max(1, Math.min(20, Number(inputs.maxSizeMb) || 5));
  const limit = multiple ? Math.max(1, Math.min(20, Number(inputs.selectionLimit) || 5)) : 1;
  if (files.length > limit) throw new Error(`Choose at most ${limit} files.`);
  const out = [];
  for (const f of files) {
    if (f.size > maxMb * 1024 * 1024) throw new Error(`${f.name} is larger than ${maxMb} MB.`);
    out.push({ uri: URL.createObjectURL(f), fileName: f.name, mimeType: f.type || 'application/octet-stream', size: f.size, base64: inputs.includeBase64 === true ? await readBase64(f) : null });
  }
  return multiple ? { ...out[0], files: out } : out[0];
}
