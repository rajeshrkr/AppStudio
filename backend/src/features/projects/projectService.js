'use strict';

const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { toIso, toPagination, toRowVersion, fromRowVersion } = require('../../shared/utils/mappers');
const { applyLocationPermissions, normalizeLocationPolicy, usesLocationRuntime, validateLocationPolicy } = require('rnlcs-generator');
const { AppError } = require('../../shared/errors/AppError');

function toProject(row) {
  return {
    projectId: row.ProjectID,
    projectName: row.ProjectName,
    description: row.Description,
    currentVersion: row.CurrentVersion,
    status: row.Status,
    screenCount: row.ScreenCount ?? 0,
    settings: row.ExpoSlug !== undefined ? toSettings(row) : undefined,
    createdBy: row.CreatedBy,
    createdDate: toIso(row.CreatedDate),
    updatedBy: row.UpdatedBy,
    lastUpdated: toIso(row.LastUpdated),
    rowVersion: toRowVersion(row.RowVer),
  };
}

/** App settings (FR-SET-003); present on single-project reads. */
function toSettings(row) {
  return {
    appDisplayName: row.AppDisplayName ?? null,
    expoSlug: row.ExpoSlug ?? null,
    androidPackage: row.AndroidPackage ?? null,
    apiBaseUrlDev: row.ApiBaseUrlDev ?? null,
    apiBaseUrlTest: row.ApiBaseUrlTest ?? null,
    apiBaseUrlProd: row.ApiBaseUrlProd ?? null,
    themePrimaryColor: row.ThemePrimaryColor ?? null,
  };
}

function toProjectVersion(row) {
  return {
    projectVersionId: row.ProjectVersionID,
    projectId: row.ProjectID,
    versionNumber: row.VersionNumber,
    releaseNotes: row.ReleaseNotes,
    isCurrent: Boolean(row.IsCurrent),
    hasSnapshot: Boolean(row.HasSnapshot),
    snapshotScreenCount: row.SnapshotScreenCount ?? 0,
    snapshotDesignCount: row.SnapshotDesignCount ?? 0,
    createdBy: row.CreatedBy,
    createdDate: toIso(row.CreatedDate),
  };
}

async function listProjects({ search, status, page, pageSize }, ctx, user) {
  const { recordsets } = await executeProcedure(
    'MobileCode_Project_Listsp',
    [
      param.nvarchar('Search', search ?? null, 100),
      param.nvarchar('Status', status ?? null, 20),
      param.int('PageNumber', page),
      param.int('PageSize', pageSize),
      param.int('UserID', user.userId),
      param.nvarchar('RoleName', user.role, 50),
    ],
    ctx,
  );
  const rows = recordsets[0] || [];
  return { items: rows.map(toProject), pagination: toPagination(rows, page, pageSize) };
}

async function getProject(projectId, ctx) {
  const row = await executeProcedureSingle('MobileCode_Project_GetByIdsp', [param.int('ProjectID', projectId)], ctx);
  return toProject(row);
}

/**
 * Device settings for a new project with a location policy (Increment 76), or null when location is not used.
 * Checked before the project is created; the stored procedures are chosen later in Settings.
 */
function createLocationSettings(locationPolicy) {
  if (locationPolicy === undefined || locationPolicy === null || !usesLocationRuntime(locationPolicy)) return null;
  const settings = applyLocationPermissions({ permissions: {}, orientation: 'portrait', reasons: {}, locationPolicy: normalizeLocationPolicy(locationPolicy) });
  const errors = validateLocationPolicy(settings.locationPolicy, settings.permissions, { requireProcedures: false });
  if (errors.length) throw AppError.badRequest(errors[0].message);
  return settings;
}

async function createProject(body, audit, ctx, user = null) {
  const locationSettings = createLocationSettings(body.locationPolicy);
  const row = await executeProcedureSingle(
    'MobileCode_Project_Createsp',
    [
      param.nvarchar('ProjectName', body.projectName, 150),
      param.nvarchar('Description', body.description, 1000),
      param.nvarchar('Status', body.status, 20),
      ...audit,
    ],
    ctx,
  );
  const project = toProject(row);
  if (locationSettings && project.projectId) {
    await executeProcedure(
      'MobileCode_ProjectPermission_Save_sp',
      [param.int('ProjectID', project.projectId), param.nvarchar('SettingsJson', JSON.stringify(locationSettings), -1), param.int('UpdatedBy', user ? user.userId : 0)],
      ctx,
    );
  }
  return project;
}

async function updateProject(projectId, body, audit, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_Project_Updatesp',
    [
      param.int('ProjectID', projectId),
      param.nvarchar('ProjectName', body.projectName, 150),
      param.nvarchar('Description', body.description, 1000),
      param.nvarchar('Status', body.status, 20),
      param.binary('RowVer', fromRowVersion(body.rowVersion), 8),
      ...audit,
    ],
    ctx,
  );
  return toProject(row);
}

async function deleteProject(projectId, audit, ctx) {
  await executeProcedure('MobileCode_Project_Deletesp', [param.int('ProjectID', projectId), ...audit], ctx);
}

async function listVersions(projectId, ctx) {
  const { recordsets } = await executeProcedure('MobileCode_ProjectVersion_Listsp', [param.int('ProjectID', projectId)], ctx);
  return { items: (recordsets[0] || []).map(toProjectVersion) };
}

async function createVersion(projectId, body, audit, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_ProjectVersion_Createsp',
    [param.int('ProjectID', projectId), param.nvarchar('BumpType', body.bumpType, 10), param.nvarchar('ReleaseNotes', body.releaseNotes, 1000), ...audit],
    ctx,
  );
  return toProjectVersion(row);
}

/** FR-SCR-004 snapshot of one project version. */
async function getVersionSnapshot(projectId, projectVersionId, ctx) {
  const { recordsets } = await executeProcedure(
    'MobileCode_ProjectVersion_GetSnapshotsp',
    [param.int('ProjectID', projectId), param.int('ProjectVersionID', projectVersionId)],
    ctx,
  );
  const v = recordsets[0][0];
  let settings = null;
  try {
    settings = v.SettingsJson ? JSON.parse(v.SettingsJson) : null;
  } catch {
    settings = null;
  }
  return {
    projectVersionId: v.ProjectVersionID,
    versionNumber: v.VersionNumber,
    createdBy: v.CreatedBy,
    createdDate: toIso(v.CreatedDate),
    hasSnapshot: Boolean(settings),
    settings,
    screens: (recordsets[1] || []).map((s) => ({
      screenId: s.ScreenID,
      screenName: s.ScreenName,
      status: s.ScreenStatus,
      designVersionNo: s.DesignVersionNo ?? null,
    })),
  };
}

async function updateSettings(projectId, body, audit, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_ProjectSetting_Updatesp',
    [
      param.int('ProjectID', projectId),
      param.nvarchar('AppDisplayName', body.appDisplayName, 100),
      param.nvarchar('ExpoSlug', body.expoSlug, 100),
      param.nvarchar('AndroidPackage', body.androidPackage, 150),
      param.nvarchar('ApiBaseUrlDev', body.apiBaseUrlDev, 400),
      param.nvarchar('ApiBaseUrlTest', body.apiBaseUrlTest, 400),
      param.nvarchar('ApiBaseUrlProd', body.apiBaseUrlProd, 400),
      param.nvarchar('ThemePrimaryColor', body.themePrimaryColor, 7),
      ...audit,
    ],
    ctx,
  );
  return toProject(row);
}


async function updateApiEndpoints(projectId, body, audit, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_ProjectApiEndpoint_Updatesp',
    [
      param.int('ProjectID', projectId),
      param.nvarchar('ApiBaseUrlDev', body.apiBaseUrlDev, 400),
      param.nvarchar('ApiBaseUrlTest', body.apiBaseUrlTest, 400),
      param.nvarchar('ApiBaseUrlProd', body.apiBaseUrlProd, 400),
      ...audit,
    ],
    ctx,
  );
  return toProject(row);
}

module.exports = {
  updateApiEndpoints,
  getVersionSnapshot,
  updateSettings,
  listProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
  listVersions,
  createVersion,
  toProject,
};
