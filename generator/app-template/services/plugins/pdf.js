/**
 * PDF, Print & Share plugin (expo-print, expo-sharing): Make PDF from HTML, Print, Share file.
 */
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const isPdfAddress = (v) => /^(file|content|https?):\/\/\S+\.pdf(\?.*)?$/i.test(v) || /^data:application\/pdf;base64,/.test(v);

export async function createPdf(inputs = {}) {
  const html = String(inputs.html ?? '');
  if (!html.trim()) throw new Error('There is no HTML to make the PDF from.');
  const r = await Print.printToFileAsync({ html, base64: inputs.includeBase64 === true });
  return { uri: r.uri, fileName: String(r.uri).split('/').pop(), mimeType: 'application/pdf', pages: r.numberOfPages, base64: r.base64 || null };
}

export async function print(inputs = {}) {
  const value = String(inputs.html ?? '').trim();
  if (!value) throw new Error('There is nothing to print.');
  try {
    await Print.printAsync(isPdfAddress(value) ? { uri: value } : { html: value });
  } catch (e) {
    // Closing the print screen is not an error.
    if (/cancel/i.test(String(e && e.message))) return null;
    throw e;
  }
  return { ok: true };
}

export async function shareFile(inputs = {}) {
  const uri = String(inputs.uri ?? '').trim();
  if (!/^(file|content):\/\//.test(uri)) throw new Error('Only a file on the phone can be shared (e.g. a PDF made with "Make PDF" or a photo).');
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.');
  const mimeType = /\.pdf$/i.test(uri) ? 'application/pdf' : /\.(jpe?g)$/i.test(uri) ? 'image/jpeg' : /\.png$/i.test(uri) ? 'image/png' : undefined;
  await Sharing.shareAsync(uri, { ...(mimeType ? { mimeType } : {}), ...(inputs.title ? { dialogTitle: String(inputs.title) } : {}) });
  return { ok: true };
}
