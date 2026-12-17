/**
 * Project assets (Project Resources) the screens use, packaged with the app (assets/resources/<key>.webp).
 * The generator writes this file with one require() per asset; a design names an asset as "resource:<key>".
 * Studio: services/resources.web.js shows them from the Studio server instead.
 */
export const RESOURCES = {};

/** Image source of an asset, or null when the app has no such asset. */
export function resourceSource(key) {
  return Object.prototype.hasOwnProperty.call(RESOURCES, key) ? RESOURCES[key] : null;
}

/** Re-render when assets change (only in the Studio). */
export const useResourceVersion = () => 0;
