/**
 * Project assets (Project Resources) in designs. A static picture is referenced by its asset key, never embedded or
 * linked: "resource:icon_home". The generated app packages the WebP file (assets/resources/icon_home.webp); the Studio
 * shows it from the server. Shared by the Studio, the server, the validator and the generator (no imports).
 *
 * Where a design may hold a reference: Image "source", screen.background.image, landing logo.
 */
export const RESOURCE_PREFIX = 'resource:';
/** Asset key: lower case letters, digits and _, starting with a letter (icon_home, logo_main). */
export const RESOURCE_KEY = /^[a-z][a-z0-9_]{0,59}$/;

/** Fixed output of each category: everything is WebP. */
export const ASSET_RULES = {
  icon: { label: 'Icon', fit: 'exact', width: 192, height: 192, lossless: true, minSide: 96, note: 'Square 192 x 192 (transparent padding)' },
  logo: { label: 'Logo', fit: 'inside', width: 512, height: 512, quality: 90, note: 'Up to 512 x 512' },
  image: { label: 'Image', fit: 'inside', width: 1280, height: 1280, quality: 82, note: 'Up to 1280 px on the longer side' },
  background: { label: 'Background', fit: 'inside', width: 1920, height: 1920, quality: 80, note: 'Up to 1920 px on the longer side' },
  fallback: { label: 'Placeholder', fit: 'inside', width: 512, height: 512, quality: 85, note: 'Up to 512 x 512' },
};
export const ASSET_CATEGORIES = Object.keys(ASSET_RULES);

/** "Home Icon" -> "home_icon"; null when nothing usable is left. */
export function resourceKeyFromName(name) {
  const key = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .replace(/_+$/, '')
    .slice(0, 60);
  return RESOURCE_KEY.test(key) ? key : null;
}

export const isResourceRef = (v) => typeof v === 'string' && v.startsWith(RESOURCE_PREFIX) && RESOURCE_KEY.test(v.slice(RESOURCE_PREFIX.length));
export const resourceRef = (key) => `${RESOURCE_PREFIX}${key}`;
export const resourceKeyOf = (v) => (isResourceRef(v) ? v.slice(RESOURCE_PREFIX.length) : null);

/** Asset keys a design uses, with where: [{ key, pointer }]. */
export function resourceUses(design) {
  const out = [];
  const bg = design && design.screen && design.screen.background;
  if (bg && isResourceRef(bg.image)) out.push({ key: resourceKeyOf(bg.image), pointer: '/screen/background/image' });
  const visit = (list, ptr) =>
    (list || []).forEach((c, i) => {
      const p = `${ptr}/${i}`;
      if (c && c.props && isResourceRef(c.props.source)) out.push({ key: resourceKeyOf(c.props.source), pointer: `${p}/props/source` });
      if (c && c.children) visit(c.children, `${p}/children`);
      if (c && c.slots) Object.keys(c.slots).sort().forEach((s) => visit(c.slots[s], `${p}/slots/${s}`));
    });
  visit(design && design.components, '/components');
  return out;
}
