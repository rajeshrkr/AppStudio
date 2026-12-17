'use strict';

/**
 * /api/build-variables/:kind/:id   (kind: project | external-app) — Increment 98.
 * Values a build needs that must not be in the app source (e.g. EXPO_PUBLIC_API_AUTH_TOKEN for a company API).
 *   GET    /                list names (never values)
 *   PUT    /:name           { value } add or replace (stored encrypted)
 *   DELETE /:name           remove
 * The build step adds them to the build on the Studio server (buildRunner.js). Access: Admin, or a Project Manager
 * of that project / external app (checked in MobileCode_BuildVariable_CheckAccess_sp).
 */
const express = require('express');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { AppError } = require('../../shared/errors/AppError');
const { encrypt } = require('../apiEndpoints/apiCredentialService');

const router = express.Router({ mergeParams: true });
const NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
// Set by the Studio or EAS itself: a build variable must not replace them.
const RESERVED = /^(EAS_|EXPO_TOKEN$|EXPO_PUBLIC_APP_ENV$|NODE_|NPM_|CI$|PATH$)/;

function owner(req) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw AppError.badRequest('Invalid ID.');
  if (req.params.kind === 'project') return [param.int('ProjectID', id), param.int('ExternalAppID', null)];
  if (req.params.kind === 'external-app') return [param.int('ProjectID', null), param.int('ExternalAppID', id)];
  throw AppError.notFound('Unknown build variable owner.');
}
const who = (req) => [param.int('UserID', req.user.userId), param.nvarchar('RoleName', req.user.role, 50)];
const nameOf = (req) => {
  const name = String(req.params.name || '');
  if (!NAME.test(name)) throw AppError.badRequest('Variable names use capital letters, digits and _ (e.g. EXPO_PUBLIC_API_AUTH_TOKEN).');
  if (RESERVED.test(name)) throw AppError.badRequest(`${name} is set by the Studio or Expo and cannot be a build variable.`);
  return name;
};

router.get('/', async (req, res) => {
  const { recordsets } = await executeProcedure('MobileCode_BuildVariable_List_sp', [...owner(req), ...who(req)], dbContext(req));
  res.json({ items: recordsets[0] || [] });
});

router.put('/:name', async (req, res) => {
  const name = nameOf(req);
  const value = typeof (req.body && req.body.value) === 'string' ? req.body.value.trim() : '';
  if (!value) throw AppError.badRequest('Enter the value.');
  if (value.length > 4000 || /[\r\n]/.test(value)) throw AppError.badRequest('The value must be one line of up to 4000 characters.');
  await executeProcedureSingle(
    'MobileCode_BuildVariable_Save_sp',
    [...owner(req), param.nvarchar('VarName', name, 64), param.nvarchar('ValueEncrypted', encrypt(value)), ...who(req)],
    dbContext(req),
  );
  res.json({ saved: true, name });
});

router.delete('/:name', async (req, res) => {
  const name = nameOf(req);
  const r = await executeProcedureSingle('MobileCode_BuildVariable_Delete_sp', [...owner(req), param.nvarchar('VarName', name, 64), ...who(req)], dbContext(req));
  res.json({ deleted: (r && r.Deleted) || 0 });
});

module.exports = router;
