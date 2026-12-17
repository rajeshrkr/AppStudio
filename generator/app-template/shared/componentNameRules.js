/**
 * Component names (no imports): one rule for the Studio's Name field and for the design check before generation.
 * The generated code uses these names as they are (c.txtMobileNo.value, the screen state, the action steps), so a
 * name is a short camelCase word: letters and digits only, no spaces or special characters, starting with a small
 * letter (a type prefix helps: txtMobileNo, btnSubmit, grdOrders, lblTotal).
 */
export const COMPONENT_NAME_MAX = 40;
export const COMPONENT_NAME_PATTERN = /^[a-z][A-Za-z0-9]*$/;

/** Words the generated code (JavaScript) or its objects already use. */
const RESERVED = new Set(
  (
    'break case catch class const continue debugger default delete do else enum export extends false finally for function if ' +
    'import in instanceof let new null return super switch this throw true try typeof var void while with yield await async ' +
    'static implements interface package private protected public arguments eval undefined NaN Infinity ' +
    'constructor prototype toString valueOf hasOwnProperty isPrototypeOf propertyIsEnumerable toLocaleString ' +
    'c set ctx logic store styles theme params vars app event error'
  ).split(' '),
);

/** What the Name field keeps while typing: letters and digits only (spaces and special characters are dropped). */
export function cleanComponentName(text) {
  return String(text || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, COMPONENT_NAME_MAX);
}

/** Why a component name cannot be used (null: it can). taken: names of the other components on the screen. */
export function componentNameProblem(name, taken = []) {
  const text = typeof name === 'string' ? name : '';
  if (!text) return 'Enter a name, e.g. "txtMobileNo".';
  if (/\s/.test(text)) return 'No spaces: write the words together, e.g. "txtMobileNo".';
  if (/[^A-Za-z0-9]/.test(text)) return 'Only letters and digits: no spaces or special characters (- _ . @ # ...).';
  if (!/^[a-z]/.test(text)) return `Start with a small letter, e.g. "${/^[A-Z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : 'txtMobileNo'}".`;
  if (text.length > COMPONENT_NAME_MAX) return `At most ${COMPONENT_NAME_MAX} characters.`;
  if (RESERVED.has(text)) return `"${text}" is a reserved word in the generated code. Use a more specific name, e.g. "${text}Field".`;
  if ((taken || []).includes(text)) return `"${text}" is already used on this screen.`;
  return null;
}

/**
 * A valid name not used yet, made from a wish such as "Mobile No", "TextBox" or a column name: camelCase, cleaned,
 * at most COMPONENT_NAME_MAX characters, not reserved; a number is added when needed (textBox1, mobileNoBox2).
 * numbered: always add a number (new components from the palette: textBox1, textBox2).
 */
export function freeComponentName(wish, taken = [], { numbered = false } = {}) {
  const used = new Set(taken || []);
  const words = String(wish || '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  let stem = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join('');
  if (!/^[a-z]/.test(stem)) stem = `item${stem.charAt(0).toUpperCase()}${stem.slice(1)}`;
  if (componentNameProblem(stem) && !componentNameProblem(`${stem}Field`)) stem = `${stem}Field`;
  stem = stem.slice(0, COMPONENT_NAME_MAX - 3);
  if (!numbered && !componentNameProblem(stem, [...used])) return stem;
  for (let n = numbered ? 1 : 2; ; n += 1) {
    const name = `${stem}${n}`;
    if (!componentNameProblem(name, [...used])) return name;
  }
}
