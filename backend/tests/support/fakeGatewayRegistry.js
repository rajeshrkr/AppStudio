'use strict';

/**
 * TEST / DEMO HARNESS ONLY - in-memory emulation of the gateway registry procedures
 * (database/storedProcedures/090_MobileCode_GatewayOperation.sql): same parameters,
 * result sets, validation messages and THROW numbers.
 */
const ROLES = ['Developer', 'Administrator', 'Anonymous'];

function createGatewayRegistryHandlers({ state, audit, sqlError, now, nextRowVer }) {
  state.operations = state.operations || [];
  state.operationSchemas = state.operationSchemas || [];
  state.seq.operation = state.seq.operation || 0;

  const live = (id) => state.operations.find((o) => o.OperationID === id && !o.IsDeleted);
  const schemaOf = (id) => state.operationSchemas.find((s) => s.OperationID === id) || {};

  /** Mirrors MobileCode_GatewayOperation_Validatesp. */
  const validate = (p) => {
    const key = p.OperationKey;
    if (!key || !/^[a-z]/.test(key) || /[^a-z0-9._-]/.test(key) || key.length < 3) {
      throw sqlError(
        50400,
        'Operation identifier must start with a letter and use lowercase letters, digits, dots, hyphens or underscores (e.g. workorders.list).',
      );
    }
    const proc = p.ProcedureName;
    if (!proc || proc.length < 3 || /[^A-Za-z0-9_.]/.test(proc) || !/^[^.]+\.[^.]+$/.test(proc)) {
      throw sqlError(50400, 'Procedure name must be schema.procedure (letters, digits, underscores).');
    }
    if (!['Development', 'Testing'].includes(p.Environment)) throw sqlError(50400, 'Environment must be Development or Testing in the POC.');
    if (!['Read', 'Write'].includes(p.AccessType)) throw sqlError(50400, 'Classification must be Read or Write.');
    if (!['Low', 'Medium', 'High', 'Unclassified'].includes(p.RiskLevel)) throw sqlError(50400, 'Risk level must be Low, Medium, High or Unclassified.');
    if (p.TimeoutSeconds == null || p.TimeoutSeconds < 1 || p.TimeoutSeconds > 30) throw sqlError(50400, 'Timeout must be between 1 and 30 seconds.');
    if (!p.AllowedRoles || !String(p.AllowedRoles).trim()) throw sqlError(50400, 'Choose at least one allowed role.');
    if (
      String(p.AllowedRoles)
        .split(',')
        .some((r) => !ROLES.includes(r.trim()))
    ) {
      throw sqlError(50400, 'Allowed roles can only be Developer, Administrator and Anonymous.');
    }
  };
  const isJson = (text) => {
    try {
      JSON.parse(text);
      return true;
    } catch {
      return false;
    }
  };
  const duplicate = (p, exceptId) =>
    state.operations.some((o) => !o.IsDeleted && o.OperationKey === p.OperationKey && o.Environment === p.Environment && o.OperationID !== exceptId);
  const listRow = (o) => {
    const s = schemaOf(o.OperationID);
    return {
      OperationID: o.OperationID,
      OperationKey: o.OperationKey,
      ProcedureName: o.ProcedureName,
      Environment: o.Environment,
      AccessType: o.AccessType,
      RiskLevel: o.RiskLevel,
      AllowedRoles: o.AllowedRoles,
      TimeoutSeconds: o.TimeoutSeconds,
      CreatedBy: o.CreatedBy,
      CreatedDate: o.CreatedDate,
      UpdatedBy: o.UpdatedBy,
      UpdatedDate: o.UpdatedDate,
      HasResultSchema: s.ResultSetsJson != null,
      SchemaSource: s.SchemaSource ?? null,
    };
  };
  const byId = (id) => {
    const o = live(id);
    if (!o) throw sqlError(50404, 'Gateway operation not found.');
    const s = schemaOf(id);
    return [
      [
        {
          ...listRow(o),
          RowVer: o.RowVer,
          ParametersJson: s.ParametersJson ?? null,
          ResultSetsJson: s.ResultSetsJson ?? null,
          SchemaUpdatedBy: s.UpdatedBy ?? null,
          SchemaUpdatedDate: s.UpdatedDate ?? null,
        },
      ],
    ];
  };
  const fields = (p) => ({
    OperationKey: String(p.OperationKey ?? '').trim(),
    ProcedureName: String(p.ProcedureName ?? '').trim(),
    Environment: p.Environment,
    AccessType: p.AccessType,
    RiskLevel: p.RiskLevel,
    AllowedRoles: p.AllowedRoles,
    TimeoutSeconds: p.TimeoutSeconds,
  });

  return {
    MobileCode_GatewayOperation_Listsp: (p) => {
      const search = p.Search ? String(p.Search).trim().toLowerCase() : '';
      const rows = state.operations
        .filter(
          (o) =>
            !o.IsDeleted &&
            (p.Environment == null || o.Environment === p.Environment) &&
            (p.AccessType == null || o.AccessType === p.AccessType) &&
            (!search || o.OperationKey.toLowerCase().includes(search) || o.ProcedureName.toLowerCase().includes(search)),
        )
        .sort((a, b) => a.OperationKey.localeCompare(b.OperationKey) || a.Environment.localeCompare(b.Environment))
        .map(listRow);
      return [rows];
    },
    MobileCode_GatewayOperation_GetByIdsp: (p) => byId(p.OperationID),
    MobileCode_GatewayOperation_GetByKeysp: (p) => {
      const o = state.operations.find((x) => !x.IsDeleted && x.OperationKey === p.OperationKey && x.Environment === p.Environment);
      if (!o) return [[]];
      const s = schemaOf(o.OperationID);
      return [[{ ...listRow(o), ParametersJson: s.ParametersJson ?? null, ResultSetsJson: s.ResultSetsJson ?? null }]];
    },
    MobileCode_GatewayOperation_Createsp: (p) => {
      const f = fields(p);
      validate(f);
      if (!p.ParametersJson || !isJson(p.ParametersJson)) throw sqlError(50400, 'Procedure parameters could not be read. Discover the procedure again.');
      if (duplicate(f)) throw sqlError(50409, 'This operation identifier is already registered for this environment.');
      const o = {
        OperationID: ++state.seq.operation,
        ...f,
        IsDeleted: false,
        CreatedBy: p.UserName,
        CreatedDate: now(),
        UpdatedBy: null,
        UpdatedDate: null,
        RowVer: nextRowVer(),
      };
      state.operations.push(o);
      state.operationSchemas.push({
        OperationID: o.OperationID,
        ParametersJson: p.ParametersJson,
        ResultSetsJson: null,
        SchemaSource: null,
        UpdatedBy: p.UserName,
        UpdatedDate: now(),
      });
      audit({
        ModuleName: 'Gateway',
        ActionName: 'Register',
        UserName: p.UserName,
        CorrelationID: p.CorrelationID,
        EntityType: 'GatewayOperation',
        EntityID: o.OperationID,
        Details: JSON.stringify({
          operationKey: f.OperationKey,
          procedureName: f.ProcedureName,
          environment: f.Environment,
          accessType: f.AccessType,
          riskLevel: f.RiskLevel,
          allowedRoles: f.AllowedRoles,
          timeoutSeconds: f.TimeoutSeconds,
        }),
        ClientIP: p.ClientIP,
      });
      return byId(o.OperationID);
    },
    MobileCode_GatewayOperation_Updatesp: (p) => {
      const o = live(p.OperationID);
      if (!o) throw sqlError(50404, 'Gateway operation not found.');
      const f = fields(p);
      validate(f);
      if (!p.ParametersJson || !isJson(p.ParametersJson)) throw sqlError(50400, 'Procedure parameters could not be read. Discover the procedure again.');
      if (duplicate(f, o.OperationID)) throw sqlError(50409, 'This operation identifier is already registered for this environment.');
      if (p.RowVer && Buffer.compare(Buffer.from(p.RowVer), o.RowVer) !== 0) {
        throw sqlError(50409, 'This operation was changed by another user. Reload it and try again.');
      }
      const details = JSON.stringify({
        fromAccessType: o.AccessType,
        accessType: f.AccessType,
        fromRiskLevel: o.RiskLevel,
        riskLevel: f.RiskLevel,
        fromAllowedRoles: o.AllowedRoles,
        allowedRoles: f.AllowedRoles,
        fromProcedureName: o.ProcedureName,
        procedureName: f.ProcedureName,
        operationKey: f.OperationKey,
        environment: f.Environment,
        timeoutSeconds: f.TimeoutSeconds,
      });
      const procedureChanged = o.ProcedureName !== f.ProcedureName;
      Object.assign(o, f, { UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      const s = schemaOf(o.OperationID);
      Object.assign(s, {
        ParametersJson: p.ParametersJson,
        ResultSetsJson: procedureChanged ? null : s.ResultSetsJson,
        SchemaSource: procedureChanged ? null : s.SchemaSource,
        UpdatedBy: p.UserName,
        UpdatedDate: now(),
      });
      audit({
        ModuleName: 'Gateway',
        ActionName: 'Update',
        UserName: p.UserName,
        CorrelationID: p.CorrelationID,
        EntityType: 'GatewayOperation',
        EntityID: o.OperationID,
        Details: details,
        ClientIP: p.ClientIP,
      });
      return byId(o.OperationID);
    },
    MobileCode_GatewayOperation_Deletesp: (p) => {
      const o = live(p.OperationID);
      if (!o) throw sqlError(50404, 'Gateway operation not found.');
      o.IsDeleted = true;
      o.UpdatedBy = p.UserName;
      o.UpdatedDate = now();
      audit({
        ModuleName: 'Gateway',
        ActionName: 'Unregister',
        UserName: p.UserName,
        CorrelationID: p.CorrelationID,
        EntityType: 'GatewayOperation',
        EntityID: o.OperationID,
        Details: JSON.stringify({ operationKey: o.OperationKey, environment: o.Environment, procedureName: o.ProcedureName }),
        ClientIP: p.ClientIP,
      });
      return [];
    },
    MobileCode_GatewayOperationSchema_Savesp: (p) => {
      const o = live(p.OperationID);
      if (!o) throw sqlError(50404, 'Gateway operation not found.');
      if (!p.ResultSetsJson || !isJson(p.ResultSetsJson)) throw sqlError(50400, 'Result-set fields must be valid JSON.');
      if (!['Discovered', 'Manual'].includes(p.SchemaSource)) throw sqlError(50400, 'Schema source must be Discovered or Manual.');
      Object.assign(schemaOf(o.OperationID), { ResultSetsJson: p.ResultSetsJson, SchemaSource: p.SchemaSource, UpdatedBy: p.UserName, UpdatedDate: now() });
      audit({
        ModuleName: 'Gateway',
        ActionName: 'SchemaSave',
        UserName: p.UserName,
        CorrelationID: p.CorrelationID,
        EntityType: 'GatewayOperation',
        EntityID: o.OperationID,
        Details: JSON.stringify({ schemaSource: p.SchemaSource, resultSets: JSON.parse(p.ResultSetsJson).length }),
        ClientIP: p.ClientIP,
      });
      return byId(o.OperationID);
    },
    MobileCode_GatewayOperation_Validatesp: (p) => {
      validate(p);
      return [];
    },
  };
}

module.exports = { createGatewayRegistryHandlers };
