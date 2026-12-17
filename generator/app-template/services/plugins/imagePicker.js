/**
 * Image Picker plugin (expo-image-picker + expo-image-manipulator): Take photo / Choose from gallery.
 * Every picture is made at most "Largest side" pixels and saved as JPEG; with "base64" the text is included, ready to
 * send to a stored procedure. Returns null when the user cancels.
 */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const QUALITY = { low: 0.4, medium: 0.6, high: 0.8 };
const ASPECTS = { '1:1': [1, 1], '4:3': [4, 3], '16:9': [16, 9] };

/** Makes one picked picture smaller (when needed) and returns the step result. */
async function shrink(asset, inputs, index) {
  const maxSize = Math.max(320, Math.min(4096, Number(inputs.maxSize) || 1280));
  const longer = Math.max(asset.width || 0, asset.height || 0);
  const context = ImageManipulator.manipulate(asset.uri);
  if (longer > maxSize) context.resize(asset.width >= asset.height ? { width: maxSize } : { height: maxSize });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: QUALITY[inputs.quality] || QUALITY.medium, format: SaveFormat.JPEG, base64: inputs.includeBase64 === true });
  const base64 = saved.base64 || null;
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return {
    uri: saved.uri,
    fileName: `photo_${stamp}${index ? `_${index + 1}` : ''}.jpg`,
    mimeType: 'image/jpeg',
    width: saved.width,
    height: saved.height,
    // Size of the saved JPEG (from the base64 text when included, else the picked file's size as an estimate).
    size: base64 ? Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0) : asset.fileSize || null,
    base64,
  };
}

function pickerOptions(inputs) {
  const crop = inputs.allowsEditing === true && inputs.multiple !== true;
  return {
    mediaTypes: ['images'],
    quality: 1, // compressed once, in shrink()
    allowsEditing: crop,
    ...(crop && ASPECTS[inputs.aspect] ? { aspect: ASPECTS[inputs.aspect] } : {}),
    exif: false,
  };
}

async function finish(result, inputs) {
  if (!result || result.canceled || !result.assets || !result.assets.length) return null;
  const files = [];
  for (let i = 0; i < result.assets.length; i += 1) files.push(await shrink(result.assets[i], inputs, i));
  return inputs.multiple === true ? { ...files[0], files } : files[0];
}

export async function takePhoto(inputs = {}) {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('Camera permission is off. Allow it in the phone settings to take a photo.');
  return finish(await ImagePicker.launchCameraAsync(pickerOptions(inputs)), inputs);
}

export async function pickImage(inputs = {}) {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Photos permission is off. Allow it in the phone settings to choose a picture.');
  const multiple = inputs.multiple === true;
  const options = { ...pickerOptions(inputs), allowsMultipleSelection: multiple, ...(multiple ? { selectionLimit: Math.max(1, Math.min(20, Number(inputs.selectionLimit) || 5)) } : {}) };
  return finish(await ImagePicker.launchImageLibraryAsync(options), inputs);
}
