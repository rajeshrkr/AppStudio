'use strict';

const projectService = require('./projectService');
const { auditParams, dbContext } = require('../../shared/utils/requestContext');

async function list(req, res) {
  res.json(await projectService.listProjects(req.valid.query, dbContext(req), req.user));
}

async function getById(req, res) {
  res.json(await projectService.getProject(req.valid.params.projectId, dbContext(req)));
}

async function create(req, res) {
  const project = await projectService.createProject(req.valid.body, auditParams(req), dbContext(req), req.user);
  res.status(201).location(`/api/projects/${project.projectId}`).json(project);
}

async function update(req, res) {
  res.json(await projectService.updateProject(req.valid.params.projectId, req.valid.body, auditParams(req), dbContext(req)));
}

async function remove(req, res) {
  await projectService.deleteProject(req.valid.params.projectId, auditParams(req), dbContext(req));
  res.status(204).end();
}

async function updateSettings(req, res) {
  res.json(await projectService.updateSettings(req.valid.params.projectId, req.valid.body, auditParams(req), dbContext(req)));
}

async function updateApiEndpoints(req, res) {
  res.json(await projectService.updateApiEndpoints(req.valid.params.projectId, req.valid.body, auditParams(req), dbContext(req)));
}

async function listVersions(req, res) {
  res.json(await projectService.listVersions(req.valid.params.projectId, dbContext(req)));
}

async function getVersionSnapshot(req, res) {
  res.json(await projectService.getVersionSnapshot(req.valid.params.projectId, req.valid.params.projectVersionId, dbContext(req)));
}

async function createVersion(req, res) {
  const version = await projectService.createVersion(req.valid.params.projectId, req.valid.body, auditParams(req), dbContext(req));
  res.status(201).json(version);
}

module.exports = { updateApiEndpoints, getVersionSnapshot, updateSettings, list, getById, create, update, remove, listVersions, createVersion };
