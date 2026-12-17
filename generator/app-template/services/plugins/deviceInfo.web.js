/** Device Info in the Studio (Preview): browser values and a fixed sample device ID. */
export async function getInfo() {
  return { brand: 'Studio', model: 'Preview', osName: 'web', osVersion: navigator.platform || '', appVersion: 'preview', buildNumber: '0', deviceId: 'PREVIEW-DEVICE', simulated: true };
}
