'use strict';

const { validateDesign, validateProjectDesigns, validateGatewayBindings, gatewayOperationKeys, isProjectProcedureKey, LIMITS, resourceRefs } = require('rnlcs-generator');
const { config } = require('../../shared/config');
const { registryForOperationKeys } = require('../gateway/registryService');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { projectCustomizations } = require('../components/componentCustomizationService');
const { AppError } = require('../../shared/errors/AppError');
const { toIso } = require('../../shared/utils/mappers');
const { assertApprovedDesign, publishedComponents, checkDesignComponents } = require('../components/componentPolicy');
const { readResources } = require('../projects/resourceStore');
const { normalizeContract } = require('../genericApi/genericApiContract');
const { enabledPlugins } = require('../projects/pluginStore');

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function toVersion(row, includeDesign = false) {
  const v = {
    versionNo: row.VersionNo,
    schemaVersion: row.SchemaVersion,
    comment: row.Comment,
    isCurrent: Boolean(row.IsCurrent),
    createdBy: row.CreatedBy,
    createdDate: toIso(row.CreatedDate),
  };
  if (row.DesignLength != null) v.designLength = row.DesignLength;
  if (includeDesign) v.design = parseJson(row.DesignJson);
  return v;
}

async function getCurrentDesign(screenId, ctx) {
  const row = await executeProcedureSingle('MobileCode_ScreenDesign_GetCurrentsp', [param.int('ScreenID', screenId)], ctx);
  return {
    screenId: row.ScreenID,
    projectId: row.ProjectID,
    projectName: row.ProjectName,
    screenName: row.ScreenName,
    versionNo: row.CurrentDesignVersionNo ?? 0,
    design: parseJson(row.DesignJson),
    savedBy: row.DesignSavedBy || null,
    savedDate: toIso(row.DesignSavedDate),
  };
}

/**
 * Generic API called directly by the app (Execution Mode: Generic API, apps connect "Directly"): the addresses per
 * environment, the request / response mapping and the app sign-in details the app needs to run the login itself.
 * Never a secret: a shared Generic API key would be inside the APK, so the export stops instead.
 */
async function directApiInput(projectId, ctx, appLoginRow, appLogin) {
  const mode = await executeProcedureSingle('MobileCode_ProjectExecutionMode_Get_sp', [param.int('ProjectID', projectId)], ctx);
  if (!mode || mode.ExecutionMode !== 'GENERIC_API' || mode.AppConnection !== 'DIRECT') return null;
  if ((mode.AuthType || 'None') !== 'None') {
    throw AppError.badRequest('Apps that call the Generic API directly cannot use a shared key (it would be inside the APK). In Project > Execution Mode set "Sign-in to the Generic API" to None and use a per-user token, or connect through the Studio server.');
  }
  let contract;
  try {
    contract = normalizeContract(mode.ContractJson ? JSON.parse(mode.ContractJson) : {});
  } catch {
    throw AppError.badRequest('The saved Generic API mapping is not valid. Open Project > Execution Mode and save it again.');
  }
  if (appLogin && appLoginRow) {
    Object.assign(appLogin, {
      userIdColumn: appLoginRow.UserIdColumn || 'UserID',
      tokenColumn: appLoginRow.TokenColumn || '',
      tokenOperationKey: appLoginRow.TokenOperationKey || '',
      userIdParameter: (appLoginRow.UserIdParameter || 'UserID').trim(),
      deviceIdParameter: typeof appLoginRow.DeviceIdParameter === 'string' ? appLoginRow.DeviceIdParameter.trim() : 'DeviceID',
    });
  }
  return {
    urls: { development: mode.GenericApiUrlDev || null, testing: mode.GenericApiUrlTest || null, production: mode.GenericApiUrlProd || null },
    contract,
  };
}

/** Loads the project's screens with their current designs (generation input and project-level checks). */
async function getProjectDesignData(projectId, ctx, projectVersionId = null) {
  const { recordsets } = await executeProcedure(
    'MobileCode_Project_GetExportDatasp',
    [param.int('ProjectID', projectId), param.int('ProjectVersionID', projectVersionId)],
    ctx,
  );
  const p = recordsets[0][0];
  // A version export uses the settings recorded in its snapshot (FR-SCR-004), never today's settings.
  let settings = {
    projectName: p.ProjectName,
    appDisplayName: p.AppDisplayName,
    expoSlug: p.ExpoSlug,
    androidPackage: p.AndroidPackage,
    apiBaseUrlDev: p.ApiBaseUrlDev,
    apiBaseUrlTest: p.ApiBaseUrlTest,
    apiBaseUrlProd: p.ApiBaseUrlProd,
    themePrimaryColor: p.ThemePrimaryColor,
  };
  if (projectVersionId) {
    const snapshot = parseJson(p.SettingsJson);
    if (!snapshot) {
      throw AppError.conflict(`Version ${p.CurrentVersion} was created before design snapshots existed. Create a new version to export it reproducibly.`);
    }
    settings = { ...snapshot };
  }
  const screens = (recordsets[1] || []).map((s) => ({
    screenId: s.ScreenID,
    screenName: s.ScreenName,
    screenType: s.ScreenType || 'Screen',
    isAppStartScreen: Boolean(s.IsAppStartScreen),
    landingConfig: parseJson(s.LandingConfigJson),
    status: s.Status,
    designVersionNo: s.CurrentDesignVersionNo ?? null,
    design: parseJson(s.DesignJson),
  }));
  const permissionRecord = await executeProcedureSingle('MobileCode_ProjectPermission_Get_sp', [param.int('ProjectID', projectId)], ctx);
  const deviceSettings = permissionRecord ? JSON.parse(permissionRecord.SettingsJson) : null;
  // Gateway registry entries, the project's allowed procedures and public URLs come from the server at export time.
  // Project procedures ("<connectionId>:<schema>.<procedure>") are checked against the project allowlist;
  // only legacy operation keys are looked up in the gateway registry.
  const locationPolicy = (deviceSettings && deviceSettings.locationPolicy) || {};
  const operationKeys = [
    ...new Set([
      ...screens.flatMap((s) => gatewayOperationKeys(s.design)),
      ...[locationPolicy.geofence, locationPolicy.tracking].map((c) => c && c.operationId).filter((k) => typeof k === 'string'),
    ]),
  ];
  const legacyKeys = operationKeys.filter((k) => !isProjectProcedureKey(k));
  let projectProcedures = [];
  if (operationKeys.some(isProjectProcedureKey)) {
    const { recordsets } = await executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp', [param.int('ProjectID', projectId)], ctx);
    projectProcedures = (recordsets[0] || []).map((r) => `${r.ConnectionID}:${r.SchemaName}.${r.ProcedureName}`);
  }
  const gateway = {
    baseUrls: { ...config.gateway.publicBaseUrls },
    operations: legacyKeys.length ? await registryForOperationKeys(legacyKeys, ctx) : [],
    projectProcedures,
  };
  // App sign-in (Increment 90): the app sends its login call to the sign-in endpoint (no user list or secret here).
  const appLoginRow = await executeProcedureSingle('MobileCode_ProjectAppLogin_Get_sp', [param.int('ProjectID', projectId)], ctx);
  const appLogin = appLoginRow && appLoginRow.IsEnabled ? { operationKey: appLoginRow.LoginOperationKey, sessionHours: Number(appLoginRow.SessionHours) || 8 } : null;
  const directApi = await directApiInput(projectId, ctx, appLoginRow, appLogin);
  return {
    projectVersionId: projectVersionId || null,
    appLogin,
    gateway,
    // Execution Mode Generic API + "Directly": the app calls the company API itself (no Studio server at run time).
    ...(directApi ? { directApi } : {}),
    project: {
      projectId: p.ProjectID,
      projectName: settings.projectName,
      currentVersion: p.CurrentVersion,
      status: p.Status,
      appDisplayName: settings.appDisplayName ?? null,
      expoSlug: settings.expoSlug ?? null,
      androidPackage: settings.androidPackage ?? null,
      apiBaseUrlDev: settings.apiBaseUrlDev ?? null,
      apiBaseUrlTest: settings.apiBaseUrlTest ?? null,
      apiBaseUrlProd: settings.apiBaseUrlProd ?? null,
      themePrimaryColor: settings.themePrimaryColor ?? null,
      deviceSettings,
    },
    screens,
    approvedComponents: await publishedComponents(ctx),
    // Built-in components edited in the component library, as this project's library version has them.
    componentCustomizations: await projectCustomizations(projectId, ctx),
    // Project assets (WebP) the screens and the landing logo use: packaged into the app.
    resources: await readResources(projectId, ctx, usedResourceKeys(screens)),
    // Plugins the project turned on (Data > Plugins); the export packages those the screens call.
    plugins: await enabledPlugins(projectId, ctx),
  };
}

/** Asset keys the screens (and the landing logo) use. */
function usedResourceKeys(screens) {
  const keys = new Set();
  screens.forEach((s) => {
    resourceRefs.resourceUses(s.design).forEach((u) => keys.add(u.key));
    if (s.landingConfig && resourceRefs.isResourceRef(s.landingConfig.logoUri)) keys.add(resourceRefs.resourceKeyOf(s.landingConfig.logoUri));
  });
  return keys;
}

/** The project's app variables (App Settings > App variables, Increment 81). */
const projectAppVariables = (data) => {
  const list = data && data.project && data.project.deviceSettings ? data.project.deviceSettings.appVariables : null;
  return Array.isArray(list) ? list : [];
};

/**
 * Validates and saves a design as a new immutable version (FR-DJ-003, FR-SCR-003).
 * screen.screenId inside the document is normalized to the target screen.
 */
async function saveDesign(screenId, { design, comment, expectedVersionNo }, audit, ctx) {
  const size = Buffer.byteLength(JSON.stringify(design ?? null), 'utf8');
  if (size > LIMITS.MAX_DESIGN_BYTES) {
    throw AppError.badRequest(`The design is ${Math.ceil(size / 1024)} KB; the limit is ${LIMITS.MAX_DESIGN_BYTES / 1024} KB.`);
  }

  const current = await getCurrentDesign(screenId, ctx);
  const data = await getProjectDesignData(current.projectId, ctx);
  // Component library customizations of the project (added properties and events of built-in components).
  const customizations = data.componentCustomizations;
  const result = validateDesign(design, { customizations });
  if (!result.valid) throw AppError.badRequest('The design has validation errors.', result.errors);

  await assertApprovedDesign(design, ctx);
  const normalized = { ...design, screen: { ...design.screen, screenId } };

  // App variables (Increment 81): app.<name> and app_<name> must be in the project's list.
  const appCheck = validateDesign(normalized, { appVariables: projectAppVariables(data), customizations });
  if (!appCheck.valid) throw AppError.badRequest('The design has validation errors.', appCheck.errors);
  const screens = data.screens.map((s) => (s.screenId === screenId ? { ...s, design: normalized } : s)).filter((s) => s.design);
  const projectCheck = validateProjectDesigns(screens, { checkNavigation: false });
  if (!projectCheck.valid) throw AppError.badRequest('The design conflicts with other screens in the project.', projectCheck.errors);
  const bindings = await checkGatewayBindings(normalized, current.projectId, ctx);
  if (bindings.length) throw AppError.badRequest('The design uses gateway operations that do not match the registry.', bindings);

  const row = await executeProcedureSingle(
    'MobileCode_ScreenDesign_Savesp',
    [
      param.int('ScreenID', screenId),
      param.nvarchar('DesignJson', JSON.stringify(normalized)),
      param.nvarchar('SchemaVersion', normalized.schemaVersion, 10),
      param.nvarchar('Comment', comment ?? null, 500),
      param.int('ExpectedVersionNo', expectedVersionNo ?? null),
      ...audit,
    ],
    ctx,
  );
  return { ...toVersion(row), design: normalized };
}

/** Same checks as save, without writing (used by the Studio editor's Validate button). */
async function validateOnly(screenId, design, ctx) {
  const current = await getCurrentDesign(screenId, ctx);
  const data = await getProjectDesignData(current.projectId, ctx);
  const customizations = data.componentCustomizations;
  const result = validateDesign(design, { customizations });
  if (!result.valid) return result;
  const approvalErrors = checkDesignComponents(design, await publishedComponents(ctx));
  if (approvalErrors.length) return { valid: false, errors: approvalErrors };
  const normalized = { ...design, screen: { ...design.screen, screenId } };
  const appCheck = validateDesign(normalized, { appVariables: projectAppVariables(data), customizations });
  if (!appCheck.valid) return appCheck;
  const screens = data.screens.map((s) => (s.screenId === screenId ? { ...s, design: normalized } : s)).filter((s) => s.design);
  const projectCheck = validateProjectDesigns(screens, { checkNavigation: false });
  const errors = [...projectCheck.errors, ...(await checkGatewayBindings(normalized, current.projectId, ctx))];
  return { valid: errors.length === 0, errors };
}

/**
 * Project-allowed SQL procedures are direct project data sources, not legacy gateway
 * registry entries. Verify the allowlist on EVERY save/validate, including revocations.
 * Legacy gateway operation IDs continue through their original registry validation.
 */
async function checkGatewayBindings(design, projectId, ctx) {
  const keys = gatewayOperationKeys(design);
  if (!keys.length) return [];
  const directRef = /^(\d+):([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;
  const directKeys = keys.filter(k => directRef.test(k));
  const legacyKeys = keys.filter(k => !directRef.test(k));
  const errors = [];
  if (directKeys.length) {
    const { recordsets } = await executeProcedure('MobileCode_ProjectAllowedProcedure_List_sp',
      [param.int('ProjectID', projectId)], ctx);
    const allowed = recordsets[0] || [];
    for (const key of directKeys) {
      const [, connectionId, schema, procedure] = directRef.exec(key);
      const found = allowed.some(row => Number(row.ConnectionID) === Number(connectionId)
        && String(row.SchemaName).toLowerCase() === schema.toLowerCase()
        && String(row.ProcedureName).toLowerCase() === procedure.toLowerCase());
      if (!found) {
        (design.dataSources || []).forEach((source, index) => {
          if (source?.kind === 'gateway' && source.operationId === key) {
            errors.push({field:`/dataSources/${index}/operationId`,
              message:`Stored procedure "${key}" is not allowed for this project. Ask the Project Manager to allow it again.`});
          }
        });
      }
    }
  }
  if (legacyKeys.length) {
    // Avoid interpreting project procedure IDs as legacy gateway registrations.
    const legacyDesign = { ...design, dataSources: (design.dataSources || [])
      .filter(d => !(d?.kind === 'gateway' && directRef.test(d.operationId || ''))) };
    errors.push(...validateGatewayBindings(legacyDesign,
      await registryForOperationKeys(legacyKeys, ctx), { mode: 'save' }).errors);
  }
  return errors;
}

async function listVersions(screenId, ctx) {
  const { recordsets } = await executeProcedure('MobileCode_ScreenDesignVersion_Listsp', [param.int('ScreenID', screenId)], ctx);
  return { items: (recordsets[0] || []).map((r) => toVersion(r)) };
}

async function getVersion(screenId, versionNo, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_ScreenDesignVersion_GetByNumbersp',
    [param.int('ScreenID', screenId), param.int('VersionNo', versionNo)],
    ctx,
  );
  return toVersion(row, true);
}

module.exports = { getCurrentDesign, getProjectDesignData, saveDesign, validateOnly, listVersions, getVersion, directApiInput };
