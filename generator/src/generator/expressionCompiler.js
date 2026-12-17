'use strict';

const { GenerationError, lit, q } = require('./codeUtils');

const isExpr = (v) =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  typeof v.type === 'string' &&
  ['component', 'variable', 'screenParam', 'eventArg', 'formula', 'script'].includes(v.type);

/**
 * Compiles a Design JSON value expression to a JS expression string.
 * scope: { state: 'name of {components, variables} object', params: 'params object', event: 'event object' | null,
 *          kind: 'render' (component properties) | 'action' (data-source inputs; ctx holds the host),
 *          component: optional (id, property) => code, to write component values by name }
 * Formulas run through the shared runtime (services/expression.js), so they give the same result as in the Studio preview.
 * Returns the code; `uses` collects the runtime helpers the code needs.
 */
function compileExpr(value, scope, where, uses = new Set()) {
  if (!isExpr(value)) return lit(value);
  switch (value.type) {
    case 'component':
      // scope.component(id, property): by component name in generated screens (c.seatPicker?.value).
      if (scope.component) return scope.component(value.id, value.property);
      return `${scope.state}.components[${q(value.id)}]?.[${q(value.property)}]`;
    case 'variable':
      // App variables (Increment 81): "app_<name>", shared by all screens (services/appState.js).
      if (String(value.id).startsWith('app_'))
        return scope.kind === 'render' ? `${scope.state}.app?.[${q(String(value.id).slice(4))}]` : `ctx.host.getVariable(${q(value.id)})`;
      return `${scope.state}.variables[${q(value.id)}]`;
    case 'screenParam':
      if (scope.readable && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value.name)) return `${scope.params}.${value.name}`;
      return `${scope.params}[${q(value.name)}]`;
    case 'eventArg':
      if (!scope.event)
        throw new GenerationError(`eventArg cannot be used outside an event handler (${where}).`, [
          { field: where, message: 'eventArg is only available in actions started by an event.' },
        ]);
      uses.add('getPath');
      return `getPath(${scope.event}, ${q(value.path)})`;
    case 'formula':
      if (scope.kind === 'render') {
        uses.add('renderFormula');
        return `renderFormula(${q(value.expr)}, ${scope.state}, NAMES, ${scope.params})`;
      }
      uses.add('evaluateFormulaText');
      uses.add('formulaScope');
      return `evaluateFormulaText(${q(value.expr)}, formulaScope(ctx))`;
    default:
      throw new GenerationError(`${value.type} values are not supported.`, [
        { field: where, message: 'Use a formula, or a Custom JavaScript step that sets the value.' },
      ]);
  }
}

module.exports = { compileExpr, isExpr };
