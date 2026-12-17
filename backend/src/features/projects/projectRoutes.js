'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { projectSchemas: s } = require('./projectValidation');
const controller = require('./projectController');
const { projectScreenRouter } = require('../screens/screenRoutes');
const { projectAuditRouter } = require('../audit/auditRoutes');
const previewRouter = require('../preview/previewRoutes');
const technicalDocsRoutes = require('../technicalDocs/technicalDocsRoutes');

const { adminOnly, managerOnly, editorOnly, projectAccess } = require('../../shared/security/projectAccess');
const router = express.Router();

router.get('/', validate({ query: s.listQuery }), controller.list);
router.post('/', adminOnly, validate({ body: s.createBody }), controller.create);
router.get('/:projectId', projectAccess(), validate({ params: s.projectIdParams }), controller.getById);
router.put('/:projectId', adminOnly, validate({ params: s.projectIdParams, body: s.updateBody }), controller.update);
router.delete('/:projectId', adminOnly, validate({ params: s.projectIdParams }), controller.remove);

router.use('/:projectId/execution-mode', require('./projectExecutionModeRoutes'));
router.use('/:projectId/app-signin', require('../appSession/appSessionAdminRoutes'));

router.put('/:projectId/api-endpoints', managerOnly, projectAccess('manage'), validate({ params: s.projectIdParams, body: s.apiEndpointBody }), controller.updateApiEndpoints);

router.put('/:projectId/settings', managerOnly, projectAccess('manage'), validate({ params: s.projectIdParams, body: s.settingsBody }), controller.updateSettings);

router.get('/:projectId/versions', managerOnly, projectAccess('manage'), validate({ params: s.projectIdParams }), controller.listVersions);
router.post('/:projectId/versions', managerOnly, projectAccess('manage'), validate({ params: s.projectIdParams, body: s.createVersionBody }), controller.createVersion);
router.get('/:projectId/versions/:projectVersionId', managerOnly, projectAccess('manage'), validate({ params: s.versionParams }), controller.getVersionSnapshot);

router.use('/:projectId/device-permissions', require('./projectPermissionRoutes'));
router.use('/:projectId/icons', require('./projectIconRoutes'));
router.use('/:projectId/resources', require('./projectResourceRoutes'));
router.use('/:projectId/plugins', require('./projectPluginRoutes'));
router.use('/:projectId/technical-docs', technicalDocsRoutes);
router.use('/:projectId/screen-groups', require('../screens/screenGroupRoutes'));
router.use('/:projectId/screens', projectAccess(), projectScreenRouter);
// Generated Expo source (ZIP) to run and test locally (npx expo start) before an APK build: anyone assigned to the project.
router.use('/:projectId/exports', projectAccess(), require('../exports/exportRoutes'));
// Files changed by hand after download: put on top of the generated app for every export and build.
router.use('/:projectId/code-changes', projectAccess(), require('../codeChanges/codeChangeRoutes'));
router.use('/:projectId/audit-logs', managerOnly, projectAccess('manage'), projectAuditRouter);
// Source generation is available only through an approved build request.
// Preview: Project Managers and Developers assigned to the project (MobileCode_Access_Project_sp).
router.use('/:projectId/preview', editorOnly, projectAccess(), previewRouter);

module.exports = router;
