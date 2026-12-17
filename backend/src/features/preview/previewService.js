'use strict';

/**
 * Browser preview support (FR-PRV-001/002, Phase 4):
 *  - the saved designs of a project's screens (the preview renders saved versions, not unsaved edits),
 *  - REST calls and file uploads relayed to the project's Development/Testing API (restProxy rules),
 * Gateway data in preview uses the gateway's own executions endpoint with the Studio sign-in.
 */
const { config } = require('../../shared/config');
const { AppError } = require('../../shared/errors/AppError');
const { getProjectDesignData } = require('../designs/designService');
const { recordAudit } = require('../audit/auditService');
const { checkRestCall, describeCall } = require('./restProxy');

const ENV_SETTING = { development: 'apiBaseUrlDev', testing: 'apiBaseUrlTest' };

/** Everything the preview needs to run a project's saved screens. */
async function getPreviewData(projectId, ctx) {
  const data = await getProjectDesignData(projectId, ctx);
  const p = data.project;
  const screens = data.screens
    .filter((s) => s.status !== 'Inactive' && s.design)
    .map((s) => ({ screenId: s.screenId, screenName: s.screenName, designVersionNo: s.designVersionNo, design: s.design }));
  return {
    project: {
      projectId: p.projectId,
      projectName: p.projectName,
      appDisplayName: p.appDisplayName || p.projectName,
      themePrimaryColor: p.themePrimaryColor || null,
      currentVersion: p.currentVersion,
    },
    environments: {
      development: { apiBaseUrl: p.apiBaseUrlDev || null },
      testing: { apiBaseUrl: p.apiBaseUrlTest || null },
      production: { apiBaseUrl: p.apiBaseUrlProd || null },
    },
    // Classification of the gateway operations the screens use (for the write confirmation in preview).
    gatewayOperations: (data.gateway.operations || []).map((o) => ({
      operationKey: o.operationKey,
      environment: o.environment,
      accessType: o.accessType,
      riskLevel: o.riskLevel,
    })),
    // App variables (Increment 81): shared by the preview's screens, starting from these values.
    appVariables: Array.isArray(p.deviceSettings?.appVariables) ? p.deviceSettings.appVariables : [],
    screens,
  };
}

async function projectBaseUrl(projectId, environment, ctx) {
  const data = await getProjectDesignData(projectId, ctx);
  return data.project[ENV_SETTING[environment]] || null;
}

async function readResponse(response) {
  const max = config.preview.maxResponseBytes;
  const length = Number(response.headers.get('content-length') || 0);
  if (length > max) throw new AppError(502, 'GATEWAY_EXECUTION_FAILED', `The API response is larger than ${Math.round(max / 1048576)} MB.`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > max) throw new AppError(502, 'GATEWAY_EXECUTION_FAILED', `The API response is larger than ${Math.round(max / 1048576)} MB.`);
  const text = buffer.toString('utf8');
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Sends one relayed request; returns { status, body } like the API answered (status 0 = not reached). */
async function relay(url, init) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.preview.timeoutMs);
  try {
    const response = await fetch(url, { ...init, redirect: 'manual', signal: controller.signal });
    if (response.status >= 300 && response.status < 400)
      return { status: 502, body: { error: { message: 'The API answered with a redirect, which preview does not follow.' } } };
    return { status: response.status, body: await readResponse(response) };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err.name === 'AbortError') return { status: 0, body: { error: { message: 'The server did not respond in time.' } } };
    return { status: 0, body: { error: { message: 'Unable to reach the server. Check your connection.' } } };
  } finally {
    clearTimeout(timer);
  }
}

async function audited(base, call, ctx) {
  const started = Date.now();
  let outcome = 'Failure';
  let status = null;
  try {
    const result = await call();
    status = result.status;
    outcome = result.status >= 200 && result.status < 300 ? 'Success' : 'Failure';
    return result;
  } finally {
    await recordAudit({ ...base, outcome, details: { ...base.details, status, durationMs: Date.now() - started } }, ctx);
  }
}

/** POST /api/projects/:projectId/preview/rest-calls */
async function callRest(projectId, { environment, method, path, query, body, confirmWrite }, user, ctx) {
  const baseUrl = await projectBaseUrl(projectId, environment, ctx);
  const { url, write } = checkRestCall({ baseUrl, method, path, query, confirmWrite }, config.preview.allowedHosts);
  const headers = { Accept: 'application/json' };
  const hasBody = body !== undefined && method !== 'GET';
  if (hasBody) headers['Content-Type'] = 'application/json';
  return audited(
    {
      module: 'Preview',
      action: write ? 'RestWrite' : 'RestRead',
      userName: user.userName,
      entityType: 'Project',
      entityId: projectId,
      projectId,
      clientIp: ctx.clientIp,
      details: { environment, call: describeCall(method, url) },
    },
    () => relay(url, { method, headers, body: hasBody ? JSON.stringify(body) : undefined }),
    ctx,
  );
}

/** POST /api/projects/:projectId/preview/uploads - a File Upload with a REST target, sent as multipart/form-data. */
async function uploadFile(projectId, { environment, target, file, confirmWrite }, user, ctx) {
  const baseUrl = await projectBaseUrl(projectId, environment, ctx);
  const method = target.method || 'POST';
  const { url } = checkRestCall({ baseUrl, method, path: target.path, confirmWrite }, config.preview.allowedHosts);
  const bytes = Buffer.from(file.contentBase64, 'base64');
  if (bytes.length > config.preview.maxUploadBytes)
    throw AppError.badRequest(`Preview uploads are limited to ${Math.round(config.preview.maxUploadBytes / 1048576)} MB.`);
  const form = new FormData();
  form.append(target.field || 'file', new Blob([bytes], { type: file.mimeType || 'application/octet-stream' }), file.name);
  return audited(
    {
      module: 'Preview',
      action: 'Upload',
      userName: user.userName,
      entityType: 'Project',
      entityId: projectId,
      projectId,
      clientIp: ctx.clientIp,
      details: { environment, call: describeCall(method, url), size: bytes.length },
    },
    () => relay(url, { method, headers: { Accept: 'application/json' }, body: form }),
    ctx,
  );
}

module.exports = { getPreviewData, callRest, uploadFile };
