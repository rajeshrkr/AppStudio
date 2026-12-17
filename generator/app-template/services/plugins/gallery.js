/**
 * Save to Gallery plugin (expo-media-library): saves a picture that is on the phone. Asks for "save photos" only.
 */
import { Asset, requestPermissionsAsync } from 'expo-media-library';

export async function savePicture(inputs = {}) {
  const uri = String(inputs.uri ?? '').trim();
  if (!/^file:\/\//.test(uri)) throw new Error('Only a picture on the phone can be saved (e.g. a photo from Image Picker).');
  const permission = await requestPermissionsAsync(true, ['photo']);
  if (!permission.granted) throw new Error('Photos permission is off. Allow it in the phone settings to save pictures.');
  await Asset.create(uri);
  return { ok: true };
}
