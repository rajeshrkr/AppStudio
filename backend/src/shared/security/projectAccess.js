'use strict';
const { executeProcedureSingle, param } = require('../db/procedureClient');
const { dbContext } = require('../utils/requestContext');
const { AppError } = require('../errors/AppError');
const { requireRole } = require('./authenticate');

const adminOnly = requireRole('Admin');
const managerOnly = requireRole('Project Manager');
const editorOnly = requireRole('Project Manager', 'Developer');

async function checkProject(req, projectId, mode = 'read') {
  if (req.user.role === 'Admin') return;
  const row = await executeProcedureSingle('MobileCode_Access_Project_sp', [
    param.int('UserID', req.user.userId), param.int('ProjectID', Number(projectId)),
  ], dbContext(req));
  if (!row?.Allowed || (mode === 'manage' && req.user.role !== 'Project Manager')) throw AppError.forbidden();
}
async function checkScreen(req, screenId, mode = 'read') {
  if (req.user.role === 'Admin') { if (mode === 'manage') throw AppError.forbidden(); return; }
  const row = await executeProcedureSingle('MobileCode_Access_Screen_sp', [
    param.int('UserID', req.user.userId), param.int('ScreenID', Number(screenId)),
  ], dbContext(req));
  if (!row?.Allowed || (mode === 'manage' && req.user.role !== 'Project Manager')) throw AppError.forbidden();
}
const projectAccess = (mode = 'read') => async (req, res, next) => {
  try { await checkProject(req, req.params.projectId, mode); next(); } catch (e) { next(e); }
};
const screenAccess = (mode = 'read') => async (req, res, next) => {
  try { await checkScreen(req, req.params.screenId, mode); next(); } catch (e) { next(e); }
};
module.exports = { adminOnly, managerOnly, editorOnly, checkProject, checkScreen, projectAccess, screenAccess };
