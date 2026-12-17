/**
 * Network Status plugin (expo-network).
 */
import * as Network from 'expo-network';

async function read() {
  const s = await Network.getNetworkStateAsync();
  const online = Boolean(s.isConnected) && s.isInternetReachable !== false;
  return { online, type: String(s.type || 'UNKNOWN') };
}

export const getStatus = () => read();

export async function requireOnline(inputs = {}) {
  const s = await read();
  if (!s.online) throw new Error(String(inputs.message || 'No internet connection. Check mobile data or Wi-Fi and try again.'));
  return s;
}
