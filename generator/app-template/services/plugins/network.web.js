/** Network Status in the Studio (Preview): the browser's online flag. */
const read = async () => ({ online: navigator.onLine !== false, type: navigator.onLine === false ? 'NONE' : 'WIFI' });
export const getStatus = () => read();
export async function requireOnline(inputs = {}) {
  const s = await read();
  if (!s.online) throw new Error(String(inputs.message || 'No internet connection. Check mobile data or Wi-Fi and try again.'));
  return s;
}
