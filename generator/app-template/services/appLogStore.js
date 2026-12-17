import { File, Paths } from 'expo-file-system';

/**
 * Keeps the app log queue in a small file in the app's own storage, so errors recorded while the phone is offline
 * (or the Studio server is down) are sent later. Any storage failure only loses the queue, never breaks the app.
 */
const NAME = 'mobilecode-app-log.json';
const file = () => new File(Paths.document, NAME);

export async function loadQueue() {
  try {
    const f = file();
    if (!f.exists) return [];
    const list = JSON.parse(await f.text());
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveQueue(list) {
  try {
    const f = file();
    if (!list.length) {
      if (f.exists) f.delete();
      return;
    }
    if (!f.exists) f.create();
    await f.write(JSON.stringify(list));
  } catch {
    /* the queue stays in memory only */
  }
}
