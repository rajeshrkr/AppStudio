/**
 * Device Info plugin (expo-device, expo-application). No permission needed.
 */
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Application from 'expo-application';

export async function getInfo() {
  let deviceId = null;
  try {
    deviceId = Platform.OS === 'android' ? Application.getAndroidId() : await Application.getIosIdForVendorAsync();
  } catch {
    deviceId = null;
  }
  return {
    brand: Device.brand || Device.manufacturer || '',
    model: Device.modelName || '',
    osName: Device.osName || Platform.OS,
    osVersion: Device.osVersion || '',
    appVersion: Application.nativeApplicationVersion || '',
    buildNumber: Application.nativeBuildVersion || '',
    deviceId,
  };
}
