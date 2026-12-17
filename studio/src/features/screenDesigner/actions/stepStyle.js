/**
 * Visual grouping of action steps (presentation only).
 * Each step type gets a palette group and a colour tone used by the step palette,
 * the flow nodes and the step settings header. Unknown step types fall back to "other".
 */
export const STEP_GROUPS = [
  { key: 'data', label: 'Data', actions: ['CallAndCheck', 'CallDataSource', 'Refresh', 'ResponseCondition'] },
  { key: 'logic', label: 'Logic', actions: ['Validate', 'Condition', 'Confirm', 'StopWorkflow'] },
  { key: 'ui', label: 'Screen', actions: ['ShowMessage', 'SetProperty', 'SetVariable', 'ResetForm', 'ClearData', 'ResetToDefault', 'OpenModal', 'CloseModal'] },
  { key: 'nav', label: 'Navigate & session', actions: ['Navigate', 'OpenLink', 'SaveSession', 'ClearSession'] },
  { key: 'location', label: 'Location', actions: ['CheckLocation', 'StartTrip', 'StopTrip'] },
  { key: 'device', label: 'Device (plugins)', actions: ['CallPlugin'] },
  { key: 'code', label: 'Advanced', actions: ['CustomScript'] },
];

const TONE_BY_ACTION = Object.fromEntries(STEP_GROUPS.flatMap((g) => g.actions.map((a) => [a, g.key])));
TONE_BY_ACTION.StopWorkflow = 'stop';
// Location steps use the Navigate & session colour.
['CheckLocation', 'StartTrip', 'StopTrip', 'CallPlugin'].forEach((a) => (TONE_BY_ACTION[a] = 'nav'));

/** Colour tone key for a step action: data | logic | ui | nav | code | stop | other. */
export const stepTone = (action) => TONE_BY_ACTION[action] || 'other';

/** Step types grouped for the palette, keeping each group's order; any type not listed goes to "More". */
export function groupStepTypes(types) {
  const byAction = new Map(types.map((t) => [t.action, t]));
  const used = new Set();
  const groups = STEP_GROUPS.map((g) => ({
    ...g,
    items: g.actions.filter((a) => byAction.has(a)).map((a) => (used.add(a), byAction.get(a))),
  })).filter((g) => g.items.length);
  const rest = types.filter((t) => !used.has(t.action));
  if (rest.length) groups.push({ key: 'other', label: 'More', items: rest });
  return groups;
}
