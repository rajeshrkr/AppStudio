/** Clipboard in the Studio (Preview): the browser clipboard. */
export async function copy(inputs = {}) {
  const text = String(inputs.text ?? '');
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  return { ok: true };
}

export async function paste() {
  try {
    return { text: (await navigator.clipboard.readText()) || '' };
  } catch {
    throw new Error('The browser did not allow reading the clipboard.');
  }
}
