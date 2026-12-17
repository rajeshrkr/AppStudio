// Studio-only, ephemeral stand-in for Expo SecureStore.
// Never persist tokens or credentials in browser storage during design preview.
const values = new Map();
export async function getItemAsync(key) { return values.get(String(key)) ?? null; }
export async function setItemAsync(key, value) { values.set(String(key), String(value)); }
export async function deleteItemAsync(key) { values.delete(String(key)); }
