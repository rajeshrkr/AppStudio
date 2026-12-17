/**
 * Studio only (screen designer canvas and Preview): no device storage. Preview calls are logged by the Studio
 * server itself, and the app log is never sent from the browser. Not copied into generated apps.
 */
export async function loadQueue() {
  return [];
}

export async function saveQueue() {}
