'use strict';

/**
 * Validation/generation view of the component catalog (src/catalog/componentCatalog.json).
 * Nothing component-specific is hard-coded here: the catalog is the single source of truth.
 */
const catalog = require('../catalog/componentCatalog.json');

function propDefsFor(def) {
  return [...(def.input ? catalog.inputProps : []), ...def.props];
}

const COMPONENT_TYPES = Object.freeze(
  Object.fromEntries(
    Object.entries(catalog.components).map(([type, def]) => {
      const propDefs = propDefsFor(def);
      return [
        type,
        Object.freeze({
          label: def.label,
          props: propDefs.map((p) => p.key),
          propDefs,
          required: propDefs.filter((p) => p.required).map((p) => p.key),
          events: def.events,
          container: def.container,
          generated: def.generated,
          plannedPhase: def.plannedPhase || null, // designable now, generated from this phase
          nativeLibrary: def.nativeLibrary || null, // OD-05, approved 2026-10-23
          styleKeys: def.styleGroups.flatMap((g) => catalog.styleGroups[g].properties),
          since: def.since || '1.0', // schemaVersion that introduced the type
          topLevelOnly: Boolean(def.topLevelOnly),
        }),
      ];
    }),
  ),
);

const COMMON_KEYS = Object.freeze([...catalog.commonProps.map((p) => p.key), ...catalog.legacyCommonKeys]);
const COMMON_PROP_DEFS = catalog.commonProps;
const STYLE_PROPERTIES = catalog.styleProperties;

/**
 * Workflow actions of FRD V2.8 FR-WF-002 (the Studio calls a workflow an "Action" and a node a "Step").
 * `generated` = supported by this generator version; `branches` = the edges a node of this action may have.
 */
const STEP_EDGES = ['next', 'onError'];
const WORKFLOW_ACTIONS = Object.freeze({
  SetVariable: { generated: true, branches: STEP_EDGES },
  SetProperty: { generated: true, branches: STEP_EDGES },
  Validate: { generated: true, branches: STEP_EDGES },
  CallDataSource: { generated: true, branches: STEP_EDGES },
  // Increment 75: call + MsgCode check + messages in one step ('next' = success, 'onError' = failed / refused)
  CallAndCheck: { generated: true, since: '1.2', branches: STEP_EDGES },
  Navigate: { generated: true, branches: STEP_EDGES },
  SaveSession: { generated: true, branches: STEP_EDGES },
  ClearSession: { generated: true, branches: STEP_EDGES },
  // Opens the phone dialer, WhatsApp, SMS, e-mail, a web page or a map ('onError' = the phone could not open it).
  OpenLink: { generated: true, since: '1.2', branches: STEP_EDGES },
  // A device feature from a plugin (Data > Plugins), e.g. Image Picker > Take photo ('onError' = failed or cancelled).
  CallPlugin: { generated: true, since: '1.2', branches: STEP_EDGES },
  ShowMessage: { generated: true, branches: STEP_EDGES },
  Confirm: { generated: true, branches: STEP_EDGES },
  Condition: { generated: true, branches: ['nextTrue', 'nextFalse'] },
  ResponseCondition: { generated: true, branches: ['nextTrue', 'nextFalse'] },
  StopWorkflow: { generated: true, branches: [] },
  Refresh: { generated: true, branches: STEP_EDGES },
  CustomScript: { generated: true, branches: STEP_EDGES },
  // CR-002 (schema 1.2): show / hide a Modal component
  OpenModal: { generated: true, since: '1.2', branches: STEP_EDGES },
  CloseModal: { generated: true, since: '1.2', branches: STEP_EDGES },
  // Empties the fields (values and messages) of a container or the whole screen.
  ResetForm: { generated: true, since: '1.2', branches: STEP_EDGES },
  ClearData: { generated: true, since: '1.2', branches: STEP_EDGES },
  ResetToDefault: { generated: true, since: '1.2', branches: STEP_EDGES },
  // Increment 76: location & tracking (project location policy). CheckLocation: 'next' = inside / location read,
  // 'onError' = outside the approved area or location unavailable.
  StartTrip: { generated: true, since: '1.2', branches: STEP_EDGES },
  StopTrip: { generated: true, since: '1.2', branches: STEP_EDGES },
  CheckLocation: { generated: true, since: '1.2', branches: STEP_EDGES },
});

const VALUE_EXPRESSION_TYPES = ['component', 'variable', 'screenParam', 'eventArg', 'response', 'formula', 'script'];

module.exports = { catalog, COMPONENT_TYPES, COMMON_KEYS, COMMON_PROP_DEFS, STYLE_PROPERTIES, WORKFLOW_ACTIONS, VALUE_EXPRESSION_TYPES };
