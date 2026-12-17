'use strict';

/**
 * /api/external-apps (Increment 95): Expo apps developed outside the Studio.
 *   GET    /                              apps (Admin: all; Project Manager: the apps they manage)
 *   POST   /            PUT /:id          register / change an app and its Project Managers (Admin)
 *   GET    /:id                           app, managers, versions
 *   POST   /:id/versions?versionLabel=&notes=&tested=1   upload a version (body: the ZIP). Checked before it is kept:
 *                                         a rejected ZIP is not stored (it may hold the secrets it was rejected for).
 *   POST   /versions/:versionId/download  the stored ZIP of a version
 * Access is checked in the stored procedures (app managers / Admin).
 */
const express = require('express');
const { z } = require('zod');
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { requireRole } = require('../../shared/security/authenticate');
const { AppError } = require('../../shared/errors/AppError');
const { checkUpload, LIMITS } = require('./zipCheck');
const { saveVersionZip, readVersionZip } = require('./versionStore');

const router = express.Router();
const adminOnly = requireRole('Admin');
const adminOrManager = requireRole('Admin', 'Project Manager');
const who = (req) => [param.int('UserID', req.user.userId), param.nvarchar('RoleName', req.user.role, 50)];
const positiveId = (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw AppError.badRequest('Invalid ID.');
  return n;
};
const parseJson = (text, fallback) => {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
};

const appBody = z.object({
  appName: z.string().trim().min(2).max(120),
  androidPackage: z
    .string()
    .trim()
    .max(200)
    .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, 'Android package like com.company.app (lower case).'),
  description: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
  managerIds: z.array(z.number().int().positive()).min(1, 'Assign at least one Project Manager.').max(20),
});

router.get('/', adminOrManager, async (req, res) => {
  const { recordsets } = await executeProcedure('MobileCode_ExternalApp_List_sp', who(req), dbContext(req));
  res.json({ items: (recordsets[0] || []).map((a) => ({ ...a, ManagerIds: parseJson(a.ManagersJson, []).map((m) => m.userId), ManagersJson: undefined })) });
});

async function saveApp(req, res, externalAppId) {
  const parsed = appBody.safeParse(req.body || {});
  if (!parsed.success) throw AppError.badRequest(parsed.error.issues.map((i) => i.message).join(' '));
  const b = parsed.data;
  const row = await executeProcedureSingle(
    'MobileCode_ExternalApp_Save_sp',
    [
      param.int('ExternalAppID', externalAppId),
      param.nvarchar('AppName', b.appName, 120),
      param.nvarchar('AndroidPackage', b.androidPackage, 200),
      param.nvarchar('Description', b.description || null, 500),
      param.bit('IsActive', b.isActive === false ? 0 : 1),
      param.nvarchar('ManagersJson', JSON.stringify(b.managerIds), 2000),
      param.int('ChangedBy', req.user.userId),
      param.nvarchar('RoleName', req.user.role, 50),
    ],
    dbContext(req),
  );
  res.status(externalAppId ? 200 : 201).json(row);
}
router.post('/', adminOnly, (req, res) => saveApp(req, res, null));
router.put('/:id', adminOnly, (req, res) => saveApp(req, res, positiveId(req.params.id)));

router.get('/:id', adminOrManager, async (req, res) => {
  const { recordsets } = await executeProcedure('MobileCode_ExternalApp_Get_sp', [param.int('ExternalAppID', positiveId(req.params.id)), ...who(req)], dbContext(req));
  res.json({
    app: recordsets[0]?.[0] || null,
    managers: recordsets[1] || [],
    versions: (recordsets[2] || []).map((v) => ({ ...v, CheckResult: parseJson(v.CheckResultJson, {}), Profiles: parseJson(v.EasProfilesJson, []), CheckResultJson: undefined, EasProfilesJson: undefined })),
  });
});

/** Upload a version. Body: the ZIP (application/zip). Answers 201 with the version, or 422 with the problems found. */
router.post(
  '/:id/versions',
  adminOrManager,
  express.raw({ type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'], limit: LIMITS.zipBytes + 1024 }),
  async (req, res) => {
    const appId = positiveId(req.params.id);
    const label = String(req.query.versionLabel || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,39}$/.test(label)) throw AppError.badRequest('Enter a version label of up to 40 letters, digits, dots or dashes (e.g. 1.4.0).');
    const notes = String(req.query.notes || '').slice(0, 1000) || null;
    const tested = req.query.tested === '1' || req.query.tested === 'true';
    if (!tested) throw AppError.badRequest('Confirm the version was tested locally with Expo (npx expo start) before uploading.');
    // The app (and the caller's right to it) first: nothing is checked or stored for someone else's app.
    const { recordsets } = await executeProcedure('MobileCode_ExternalApp_Get_sp', [param.int('ExternalAppID', appId), ...who(req)], dbContext(req));
    const appRow = recordsets[0]?.[0];
    if (!appRow || !appRow.IsActive) throw AppError.badRequest('This app is not active.');

    const result = await checkUpload(req.body, { androidPackage: appRow.AndroidPackage });
    if (result.status !== 'Ready') {
      // One line per point (the secrets point lists each file on its own line).
      const details = result.problems.flatMap((p) => p.split('\n')).map((line) => line.replace(/^- /, '').trim()).filter(Boolean);
      res.status(422).json({ error: { code: 'UPLOAD_REJECTED', message: 'The ZIP was not accepted. Fix these points and upload again:', details }, problems: result.problems, notes: result.notes });
      return;
    }
    const stored = await saveVersionZip(appId, result.zip);
    const checkResult = { notes: result.notes, removed: result.removed, files: result.files, dynamicConfig: result.app.dynamicConfig };
    const row = await executeProcedureSingle(
      'MobileCode_ExternalAppVersion_Add_sp',
      [
        param.int('ExternalAppID', appId),
        param.nvarchar('VersionLabel', label, 40),
        param.nvarchar('Notes', notes, 1000),
        param.nvarchar('FileName', stored.fileName, 260),
        param.bigInt('SizeBytes', stored.size),
        param.nvarchar('Checksum', stored.checksum, 64),
        param.bit('TestedLocally', 1),
        param.nvarchar('Status', 'Ready', 20),
        param.nvarchar('CheckResultJson', JSON.stringify(checkResult), -1),
        param.nvarchar('AppConfigName', result.app.name ? String(result.app.name).slice(0, 120) : null, 120),
        param.nvarchar('AppVersion', result.app.version ? String(result.app.version).slice(0, 40) : null, 40),
        param.nvarchar('ExpoOwner', result.app.owner, 100),
        param.nvarchar('ExpoProjectID', result.app.projectId, 100),
        param.nvarchar('PackageManager', result.app.packageManager, 10),
        param.nvarchar('EasProfilesJson', JSON.stringify(result.app.profiles), 2000),
        ...who(req),
      ],
      dbContext(req),
    );
    res.status(201).json({ ...row, status: 'Ready', notes: result.notes, profiles: result.app.profiles });
  },
);

router.post('/versions/:versionId/download', adminOrManager, async (req, res) => {
  const v = await executeProcedureSingle('MobileCode_ExternalAppVersion_Get_sp', [param.int('ExternalAppVersionID', positiveId(req.params.versionId)), ...who(req)], dbContext(req));
  if (!v) throw AppError.notFound('App version not found.');
  const zip = await readVersionZip(v.FileName, v.Checksum).catch((e) => {
    throw AppError.notFound(e.message);
  });
  const name = `${String(v.AppName).replace(/[^A-Za-z0-9_-]+/g, '-')}-${String(v.VersionLabel).replace(/[^A-Za-z0-9._-]+/g, '-')}.zip`;
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Access-Control-Expose-Headers': 'Content-Disposition' });
  res.send(zip);
});

module.exports = router;
