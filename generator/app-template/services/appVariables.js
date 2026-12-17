/**
 * App variables (Increment 81): values shared by every screen of the app while it is open, such as the
 * cart, the cart count or the signed-in user's name. They are defined per project (App Settings) and
 * read in formulas as app.<name>; a Set variable step changes them (variable id "app_<name>").
 *
 * They live in memory only: nothing is written to the phone. Closing the app or a Clear session step
 * (sign out) starts them again from their default values.
 *
 * Dependency-free: the generator, the Studio and the generated app use this same file.
 */

export const APP_VARIABLE_TYPES = ['string', 'number', 'boolean', 'object', 'array'];
export const MAX_APP_VARIABLES = 50;
export const APP_VARIABLE_PREFIX = 'app_';
const NAME_PATTERN = /^[a-z][A-Za-z0-9]{0,39}$/;
const MAX_DEFAULT_CHARS = 4000;

/** Is this a valid app variable name (camelCase, letters and digits, starts with a small letter)? */
export const isAppVariableName = (name) => typeof name === 'string' && NAME_PATTERN.test(name);

/** "app_cart" -> "cart"; anything else -> null. */
export function appVariableName(id) {
  if (typeof id !== 'string' || !id.startsWith(APP_VARIABLE_PREFIX)) return null;
  const name = id.slice(APP_VARIABLE_PREFIX.length);
  return isAppVariableName(name) ? name : null;
}

export const appVariableId = (name) => `${APP_VARIABLE_PREFIX}${name}`;

const emptyOf = (type) => (type === 'number' ? 0 : type === 'boolean' ? false : type === 'array' ? [] : type === 'object' ? null : '');

function matchesType(value, type) {
  if (value === null) return type === 'object' || type === 'string';
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return typeof value === 'object' && !Array.isArray(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === type;
}

/** Problems in a list of app variables: [{ field, message }] (field is a JSON pointer inside the list). */
export function appVariableErrors(list) {
  const errors = [];
  if (list === undefined || list === null) return errors;
  if (!Array.isArray(list)) return [{ field: '/appVariables', message: 'App variables must be a list.' }];
  if (list.length > MAX_APP_VARIABLES) errors.push({ field: '/appVariables', message: `At most ${MAX_APP_VARIABLES} app variables.` });
  const seen = new Set();
  list.forEach((v, i) => {
    const ptr = `/appVariables/${i}`;
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      errors.push({ field: ptr, message: 'Each app variable needs a name and a type.' });
      return;
    }
    if (!isAppVariableName(v.name))
      errors.push({ field: `${ptr}/name`, message: `"${v.name ?? ''}" is not a valid name. Use letters and digits, starting with a small letter, e.g. cartCount.` });
    else if (seen.has(v.name)) errors.push({ field: `${ptr}/name`, message: `The app variable "${v.name}" is defined twice.` });
    else seen.add(v.name);
    if (!APP_VARIABLE_TYPES.includes(v.type)) errors.push({ field: `${ptr}/type`, message: `Type must be one of ${APP_VARIABLE_TYPES.join(', ')}.` });
    else if (v.default !== undefined && !matchesType(v.default, v.type))
      errors.push({ field: `${ptr}/default`, message: `The default value of "${v.name}" must be a ${v.type}.` });
    if (v.default !== undefined && JSON.stringify(v.default).length > MAX_DEFAULT_CHARS)
      errors.push({ field: `${ptr}/default`, message: `The default value of "${v.name}" is too long.` });
    if (v.description !== undefined && (typeof v.description !== 'string' || v.description.length > 200))
      errors.push({ field: `${ptr}/description`, message: 'The description must be text of at most 200 characters.' });
  });
  return errors;
}

/** Cleaned list: [{ name, type, default, description }] in the given order; invalid entries are left out. */
export function normalizeAppVariables(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list
    .filter((v) => v && typeof v === 'object' && isAppVariableName(v.name) && APP_VARIABLE_TYPES.includes(v.type) && !seen.has(v.name) && seen.add(v.name))
    .slice(0, MAX_APP_VARIABLES)
    .map((v) => ({
      name: v.name,
      type: v.type,
      default: v.default !== undefined && matchesType(v.default, v.type) ? v.default : emptyOf(v.type),
      description: typeof v.description === 'string' ? v.description.trim().slice(0, 200) : '',
    }));
}

/** Starting values { name: default } (each value is a fresh copy). */
export function initialAppValues(list) {
  return Object.fromEntries(normalizeAppVariables(list).map((v) => [v.name, JSON.parse(JSON.stringify(v.default))]));
}
