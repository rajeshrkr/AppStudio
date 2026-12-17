'use strict';

const screenService = require('./screenService');
const { auditParams, dbContext } = require('../../shared/utils/requestContext');

async function listAll(req, res) {
  res.json(await screenService.listScreens(req.valid.query, dbContext(req), req.user));
}

async function listForProject(req, res) {
  const filters = { ...req.valid.query, projectId: req.valid.params.projectId };
  res.json(await screenService.listScreens(filters, dbContext(req), req.user));
}

async function getById(req, res) {
  res.json(await screenService.getScreen(req.valid.params.screenId, dbContext(req)));
}

async function create(req, res) {
  const screen = await screenService.createScreen(req.valid.params.projectId, req.valid.body, auditParams(req), dbContext(req));
  res.status(201).location(`/api/screens/${screen.screenId}`).json(screen);
}

async function update(req, res) {
  res.json(await screenService.updateScreen(req.valid.params.screenId, req.valid.body, auditParams(req), dbContext(req)));
}

async function remove(req, res) {
  await screenService.deleteScreen(req.valid.params.screenId, auditParams(req), dbContext(req));
  res.status(204).end();
}

module.exports = { listAll, listForProject, getById, create, update, remove };
