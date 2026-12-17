/** Save to Gallery in the Studio (Preview): downloads the picture. */
export async function savePicture(inputs = {}) {
  const uri = String(inputs.uri ?? '').trim();
  if (!uri) throw new Error('There is no picture to save.');
  const a = document.createElement('a');
  a.href = uri;
  a.download = 'picture.jpg';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { ok: true };
}
