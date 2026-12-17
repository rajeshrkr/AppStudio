/**
 * PDF, Print & Share in the Studio (Preview). The browser cannot make the PDF itself: "Make PDF" opens the HTML in a
 * new tab (what the PDF will show) and returns a sample result; "Print" prints the HTML; "Share" is phone only.
 */
export async function createPdf(inputs = {}) {
  const html = String(inputs.html ?? '');
  if (!html.trim()) throw new Error('There is no HTML to make the PDF from.');
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  window.open(url, '_blank', 'noopener');
  return { uri: url, fileName: 'preview.pdf', mimeType: 'application/pdf', pages: 1, base64: inputs.includeBase64 === true ? btoa(unescape(encodeURIComponent(html))) : null, simulated: true };
}

export async function print(inputs = {}) {
  const value = String(inputs.html ?? '').trim();
  if (!value) throw new Error('There is nothing to print.');
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(frame);
  frame.srcdoc = value;
  await new Promise((r) => (frame.onload = r));
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 1000);
  return { ok: true };
}

export async function shareFile(inputs = {}) {
  if (!String(inputs.uri ?? '').trim()) throw new Error('There is no file to share.');
  return { ok: true, simulated: true };
}
