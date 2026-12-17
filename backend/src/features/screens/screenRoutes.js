'use strict';

const express = require('express');
const { validate } = require('../../shared/middleware/validate');
const { screenSchemas: s } = require('./screenValidation');
const controller = require('./screenController');
const designRouter = require('../designs/designRoutes');
const { managerOnly, projectAccess, screenAccess } = require('../../shared/security/projectAccess');

/** /api/screens */
const screenRouter = express.Router();
screenRouter.get('/', validate({ query: s.listQuery }), controller.listAll);
screenRouter.get('/:screenId', screenAccess(), validate({ params: s.screenIdParams }), controller.getById);
screenRouter.put('/:screenId', managerOnly, screenAccess('manage'), validate({ params: s.screenIdParams, body: s.updateBody }), controller.update);
screenRouter.delete('/:screenId', managerOnly, screenAccess('manage'), validate({ params: s.screenIdParams }), controller.remove);
screenRouter.use('/:screenId/design', require('../../shared/security/authenticate').requireRole('Project Manager','Developer'), screenAccess(), designRouter);

/** /api/projects/:projectId/screens */
const projectScreenRouter = express.Router({ mergeParams: true });
projectScreenRouter.get('/', validate({ params: s.projectIdParams, query: s.listQuery }), controller.listForProject);
projectScreenRouter.post('/', managerOnly, projectAccess('manage'), validate({ params: s.projectIdParams, body: s.createBody }), controller.create);

module.exports = { screenRouter, projectScreenRouter };
