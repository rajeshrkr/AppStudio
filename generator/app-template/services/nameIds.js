/**
 * Generated action steps name components and data calls the way the Studio shows them ("seatPicker", "showSeats");
 * the Studio preview uses design ids ("cmp_stmap001", "bnd_stseat01"). This turns names into ids, so both work.
 *
 *   names          { componentName: designId }
 *   dataSourceIds  { designId: dataCallName }
 */
export function nameResolver(names = {}, dataSourceIds = {}) {
  /** "seatPicker" -> "cmp_stmap001"; "visitWizard#step_details" -> "cmp_wizard01#step_details"; ids stay as they are. */
  const toId = (value) => {
    if (typeof value !== 'string') return value;
    const [base, ...rest] = value.split('#');
    return Object.prototype.hasOwnProperty.call(names, base) ? [names[base], ...rest].join('#') : value;
  };
  /** Every component name inside step settings (Clear data targets, ...) -> design id. */
  const toIds = (value) => {
    if (Array.isArray(value)) return value.map(toIds);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toIds(v)]));
    return toId(value);
  };
  const dataNames = Object.fromEntries(Object.entries(dataSourceIds).map(([id, name]) => [name, id]));
  /** "showSeats" -> "bnd_stseat01" (an id stays as it is). */
  const toDataSourceId = (value) => (Object.prototype.hasOwnProperty.call(dataNames, value) ? dataNames[value] : value);
  return { toId, toIds, toDataSourceId };
}
