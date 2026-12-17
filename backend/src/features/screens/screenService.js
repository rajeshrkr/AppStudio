'use strict';

const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { toIso, toPagination, toRowVersion, fromRowVersion } = require('../../shared/utils/mappers');

function toScreen(row) {
  return {
    screenId: row.ScreenID,
    projectId: row.ProjectID,
    projectName: row.ProjectName,
    screenName: row.ScreenName,
    description: row.Description,
    screenType: row.ScreenType,
    status: row.Status,
    isAppStartScreen: Boolean(row.IsAppStartScreen),
    landingConfig: row.LandingConfigJson ? JSON.parse(row.LandingConfigJson) : null,
    hasDesign: row.DesignJson != null,
    createdBy: row.CreatedBy,
    createdDate: toIso(row.CreatedDate),
    updatedBy: row.UpdatedBy,
    lastUpdated: toIso(row.LastUpdated),
    rowVersion: toRowVersion(row.RowVer),
  };
}

async function listScreens({ projectId, search, status, page, pageSize }, ctx, user) {
  const { recordsets } = await executeProcedure(
    'MobileCode_Screen_Listsp',
    [
      param.int('ProjectID', projectId ?? null),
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
  return { items: rows.map(toScreen), pagination: toPagination(rows, page, pageSize) };
}

async function getScreen(screenId, ctx) {
  const row = await executeProcedureSingle('MobileCode_Screen_GetByIdsp', [param.int('ScreenID', screenId)], ctx);
  return toScreen(row);
}

async function createScreen(projectId, body, audit, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_Screen_Createsp',
    [
      param.int('ProjectID', projectId),
      param.nvarchar('ScreenName', body.screenName, 150),
      param.nvarchar('Description', body.description, 1000),
      param.nvarchar('ScreenType', body.screenType, 30),
      param.nvarchar('Status', body.status, 20),
      param.bit('IsAppStartScreen', body.isAppStartScreen || false),
      param.nvarchar('LandingConfigJson', body.landingConfig ? JSON.stringify(body.landingConfig) : null, -1),
      ...audit,
    ],
    ctx,
  );
  return toScreen(row);
}

async function updateScreen(screenId, body, audit, ctx) {
  const row = await executeProcedureSingle(
    'MobileCode_Screen_Updatesp',
    [
      param.int('ScreenID', screenId),
      param.nvarchar('ScreenName', body.screenName, 150),
      param.nvarchar('Description', body.description, 1000),
      param.nvarchar('ScreenType', body.screenType, 30),
      param.nvarchar('Status', body.status, 20),
      param.bit('IsAppStartScreen', body.isAppStartScreen || false),
      param.nvarchar('LandingConfigJson', body.landingConfig ? JSON.stringify(body.landingConfig) : null, -1),
      param.binary('RowVer', fromRowVersion(body.rowVersion), 8),
      ...audit,
    ],
    ctx,
  );
  return toScreen(row);
}

async function deleteScreen(screenId, audit, ctx) {
  await executeProcedure('MobileCode_Screen_Deletesp', [param.int('ScreenID', screenId), ...audit], ctx);
}

module.exports = { listScreens, getScreen, createScreen, updateScreen, deleteScreen, toScreen };
