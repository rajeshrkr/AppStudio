'use strict';

const constants = require('./constants');
const { validateDesign, validateProjectDesigns } = require('./validation/designValidator');
const { findSecret } = require('./validation/secretScanner');
const { validateGatewayBindings, gatewayOperationKeys, isProjectProcedureKey } = require('./validation/gatewayBindings');
const { COMPONENT_TYPES, WORKFLOW_ACTIONS } = require('./validation/componentRegistry');
const { generateProject, MANIFEST_PATH } = require('./generator/projectGenerator');
const { buildZip } = require('./generator/zipWriter');
const { GenerationError } = require('./generator/codeUtils');
const locationPolicy = require('./validation/locationPolicy');
const appTheme = require('./validation/appTheme');
const appVariables = require('./validation/appVariables');
const { loadTemplateModule } = require('./shared/templateModule');
const componentCustomization = loadTemplateModule('shared/componentCustomization.js');
const { RN_COMPONENT } = loadTemplateModule('shared/screenRules.js');
const resourceRefs = loadTemplateModule('shared/resourceRefs.js');
const pluginCatalog = loadTemplateModule('shared/pluginCatalog.js');
const genericApiContract = loadTemplateModule('services/genericApiContract.js');
const catalog = require('./catalog/componentCatalog.json');
const path = require('path');

/** The standard React Native code of a component type in generated apps (the component editor starts from it). */
function standardComponentSource(type) {
  if (!catalog.components[type]) return null;
  try {
    return require('fs').readFileSync(path.join(__dirname, '..', 'app-template', 'components', `${RN_COMPONENT[type] || type}.jsx`), 'utf8');
  } catch {
    return null;
  }
}

module.exports = {
  ...constants,
  validateDesign,
  validateProjectDesigns,
  findSecret,
  validateGatewayBindings,
  gatewayOperationKeys,
  isProjectProcedureKey,
  COMPONENT_TYPES,
  WORKFLOW_ACTIONS,
  generateProject,
  buildZip,
  GenerationError,
  MANIFEST_PATH,
  ...locationPolicy,
  normalizeAppTheme: appTheme.normalizeAppTheme,
  appThemeErrors: appTheme.appThemeErrors,
  buildTheme: appTheme.buildTheme,
  normalizeAppVariables: appVariables.normalizeAppVariables,
  appVariableErrors: appVariables.appVariableErrors,
  // Built-in component customization (component library editor): rules shared with the Studio.
  customizationProblems: componentCustomization.customizationProblems,
  customizedPropDefs: componentCustomization.customizedPropDefs,
  customizedEvents: componentCustomization.customizedEvents,
  standardComponentSource,
  componentFileOf: (type) => `components/${RN_COMPONENT[type] || type}.jsx`,
  catalog,
  // Project assets (Project Resources): keys, references in designs, fixed output per category.
  resourceRefs,
  pluginCatalog,
  genericApiContract,
};
