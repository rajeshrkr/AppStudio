/**
 * Image Picker in the Studio (Preview): the browser's file chooser (on a laptop "Take photo" also opens it; on a
 * phone browser it offers the camera). The picture is made smaller in a canvas and saved as JPEG like on the phone.
 */
const QUALITY = { low: 0.4, medium: 0.6, high: 0.8 };

function choose({ camera, multiple }) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (camera) input.setAttribute('capture', 'environment');
    if (multiple) input.multiple = true;
    let done = false;
    const finish = (files) => {
      if (done) return;
      done = true;
      resolve(files);
    };
    input.addEventListener('change', () => finish([...(input.files || [])]));
    input.addEventListener('cancel', () => finish([]));
    input.click();
  });
}

function load(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${file.name} is not a picture the browser can read.`));
    img.src = url;
  });
}

async function shrink(file, inputs, index) {
  const img = await load(file);
  const maxSize = Math.max(320, Math.min(4096, Number(inputs.maxSize) || 1280));
  const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);
  g.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', QUALITY[inputs.quality] || QUALITY.medium);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return {
    uri: dataUrl,
    fileName: `photo_${stamp}${index ? `_${index + 1}` : ''}.jpg`,
    mimeType: 'image/jpeg',
    width,
    height,
    size: Math.floor((base64.length * 3) / 4),
    base64: inputs.includeBase64 === true ? base64 : null,
  };
}

async function run(files, inputs) {
  if (!files.length) return null;
  const limit = inputs.multiple === true ? Math.max(1, Math.min(20, Number(inputs.selectionLimit) || 5)) : 1;
  const list = [];
  for (let i = 0; i < Math.min(files.length, limit); i += 1) list.push(await shrink(files[i], inputs, i));
  return inputs.multiple === true ? { ...list[0], files: list } : list[0];
}

export const takePhoto = async (inputs = {}) => run(await choose({ camera: true, multiple: false }), inputs);
export const pickImage = async (inputs = {}) => run(await choose({ camera: false, multiple: inputs.multiple === true }), inputs);
