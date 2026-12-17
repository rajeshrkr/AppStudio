/**
 * Maps a validation JSON pointer (e.g. "/components/0/slots/col2/1/props/text") to the deepest
 * component id on that path, so clicking an issue selects the component it is about.
 */
export function pointerToNodeId(design, pointer) {
  if (!pointer || !pointer.startsWith('/components/')) return null;
  const parts = pointer.split('/').slice(1);
  let list = design.components;
  let found = null;
  let i = 1;
  while (i < parts.length && Array.isArray(list)) {
    const node = list[Number(parts[i])];
    if (!node) break;
    found = node.id;
    const next = parts[i + 1];
    if (next === 'children') {
      list = node.children;
      i += 2;
    } else if (next === 'slots') {
      list = node.slots?.[parts[i + 2]];
      i += 3;
    } else break;
  }
  return found;
}
