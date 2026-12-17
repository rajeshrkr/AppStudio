'use strict';

/**
 * Checks a design's gateway data sources against the operation registry (Phase 3).
 * Used on save (Design JSON spec §7.5: operationId -> registered operation) and at export.
 *
 * registry: [{ operationKey, environment: 'Development'|'Testing', accessType, riskLevel,
 *              allowedRoles: string[], parameters: [{ name, direction }], resultSets: [{ fields: [{ name, isJson, jsonPaths }] }] | null }]
 * mode 'save'  : the operation must be registered (any environment); inputs and outputs must fit it.
 * mode 'export': additionally, generated apps call the gateway WITHOUT sign-in (OD-01 until OD-04), so the
 *                operation must be registered for Development with the Anonymous role. Testing is a warning.
 */
const ANONYMOUS = 'Anonymous';

/** File Upload components that upload to a gateway operation (FR-CMP-019), with their JSON pointers. */
function gatewayUploads(design) {
  const out = [];
  const visit = (list, ptr) =>
    (Array.isArray(list) ? list : []).forEach((c, i) => {
      if (!c || typeof c !== 'object') return;
      const cptr = `${ptr}/${i}`;
      const t = c.props && c.props.uploadTarget;
      if (c.type === 'FileUpload' && t && t.kind === 'gateway' && typeof t.operationId === 'string') {
        const inputs = [t.contentParam || 'Content', t.nameParam, t.typeParam].filter(Boolean).map((param) => ({ param }));
        out.push({ kind: 'gateway', operationId: t.operationId, inputs, outputs: [], ptr: `${cptr}/props/uploadTarget`, upload: true });
      }
      if (Array.isArray(c.children)) visit(c.children, `${cptr}/children`);
      if (c.slots && typeof c.slots === 'object') Object.keys(c.slots).forEach((slot) => visit(c.slots[slot], `${cptr}/slots/${slot}`));
    });
  visit(design && design.components, '/components');
  return out;
}

/** Every gateway call a design makes: data sources and gateway uploads, each with its pointer. */
function gatewayUses(design) {
  const sources = (design && Array.isArray(design.dataSources) ? design.dataSources : [])
    .map((d, i) => (d && d.kind === 'gateway' && typeof d.operationId === 'string' ? { ...d, ptr: `/dataSources/${i}` } : null))
    .filter(Boolean);
  return [...sources, ...gatewayUploads(design)];
}

/**
 * Project-allowed stored procedures are referenced as "<connectionId>:<schema>.<procedure>".
 * They are checked against the project's allowlist, never the legacy gateway registry.
 */
const PROJECT_PROCEDURE_KEY = /^(\d+):([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;
const isProjectProcedureKey = (key) => typeof key === 'string' && PROJECT_PROCEDURE_KEY.test(key);

/**
 * options.projectProcedures: the project's allowlist as "<connectionId>:<schema>.<procedure>" strings.
 * In export mode a missing list means nothing is allowed. In save mode without a list, project
 * procedures are skipped here (the backend checks the allowlist itself).
 */
function validateGatewayBindings(design, registry, { mode = 'save', pointerPrefix = '', projectProcedures } = {}) {
  const errors = [];
  const warnings = [];
  const ops = Array.isArray(registry) ? registry : [];
  const err = (field, message) => errors.push({ field: `${pointerPrefix}${field}`, message });
  const checkAllowlist = mode === 'export' || Array.isArray(projectProcedures);
  const allowed = new Set((Array.isArray(projectProcedures) ? projectProcedures : []).map((k) => String(k).toLowerCase()));

  gatewayUses(design).forEach((d) => {
    const ptr = d.ptr;
    if (isProjectProcedureKey(d.operationId)) {
      if (checkAllowlist && !allowed.has(d.operationId.toLowerCase())) {
        err(`${ptr}/operationId`, `Stored procedure "${d.operationId}" is not allowed for this project. Ask the Project Manager to allow it under Data Sources.`);
      }
      return;
    }
    const regs = ops.filter((o) => o.operationKey === d.operationId);
    if (regs.length === 0) {
      err(`${ptr}/operationId`, `Gateway operation "${d.operationId}" is not registered. Ask an Administrator to register it under Data Sources.`);
      return;
    }
    const dev = regs.find((o) => o.environment === 'Development');
    const reference = dev || regs[0];

    const inputs = new Set((reference.parameters || []).filter((p) => p.direction !== 'out').map((p) => p.name.toLowerCase()));
    (Array.isArray(d.inputs) ? d.inputs : []).forEach((inp, j) => {
      if (inp && typeof inp.param === 'string' && !inputs.has(inp.param.replace(/^@/, '').toLowerCase())) {
        err(d.upload ? ptr : `${ptr}/inputs/${j}/param`, `"${inp.param}" is not an input parameter of ${d.operationId}.`);
      }
    });

    const sets = Array.isArray(reference.resultSets) ? reference.resultSets : null;
    (Array.isArray(d.outputs) ? d.outputs : []).forEach((out, j) => {
      if (!out || !Number.isInteger(out.resultSet)) return;
      const optr = `${ptr}/outputs/${j}`;
      if (!sets) return; // field list not discovered yet: nothing to check against
      const set = sets[out.resultSet];
      if (!set) {
        err(`${optr}/resultSet`, `${d.operationId} returns ${sets.length} result set(s); there is no result set ${out.resultSet + 1}.`);
        return;
      }
      if (out.jsonColumn !== undefined) {
        const field = (set.fields || []).find((f) => f.name.toLowerCase() === String(out.jsonColumn).toLowerCase());
        if (!field) err(`${optr}/jsonColumn`, `Result set ${out.resultSet + 1} has no column "${out.jsonColumn}".`);
        else if (!field.isJson)
          err(`${optr}/jsonColumn`, `Column "${field.name}" is not marked as JSON. An Administrator can mark it in the operation's fields.`);
        else if (
          out.path &&
          out.path !== '$' &&
          Array.isArray(field.jsonPaths) &&
          field.jsonPaths.length &&
          !field.jsonPaths.some((p) => p === out.path || p.startsWith(`${out.path}.`) || p.startsWith(`${out.path}[`))
        ) {
          warnings.push(`${pointerPrefix}${optr}/path: "${out.path}" was not seen in sample data for ${field.name}.`);
        }
      }
    });

    if (mode === 'export') {
      if (!dev) {
        err(`${ptr}/operationId`, `"${d.operationId}" is not registered for Development, which the generated app's preview build uses.`);
      } else if (!(dev.allowedRoles || []).includes(ANONYMOUS)) {
        err(
          `${ptr}/operationId`,
          `Generated apps call the gateway without sign-in until enterprise sign-in is decided (OD-04). Allow the Anonymous role on "${d.operationId}" (Development) or use another operation.`,
        );
      } else if (dev.accessType === 'Write' && dev.riskLevel !== 'Low') {
        err(`${ptr}/operationId`, `"${d.operationId}" writes data and is not Low risk, so the gateway will refuse it (CLR-003).`);
      }
      const test = regs.find((o) => o.environment === 'Testing');
      if (!test) warnings.push(`Gateway operation "${d.operationId}" is not registered for Testing; the preview-testing build cannot load it.`);
      else if (!(test.allowedRoles || []).includes(ANONYMOUS))
        warnings.push(`Gateway operation "${d.operationId}" (Testing) does not allow Anonymous; the preview-testing build cannot load it.`);
    }
  });
  return { errors, warnings };
}

/** Distinct gateway operation identifiers a design uses (data sources and gateway uploads). */
function gatewayOperationKeys(design) {
  return [...new Set(gatewayUses(design).map((d) => d.operationId))];
}

module.exports = { validateGatewayBindings, gatewayOperationKeys, isProjectProcedureKey };
