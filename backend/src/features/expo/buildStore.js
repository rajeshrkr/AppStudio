'use strict';

/** Build records in the Studio database (stored procedures only). ctx = dbContext(req) or a system context. */
const { executeProcedure, executeProcedureSingle, param } = require('../../shared/db/procedureClient');

const nv = (name, value, length) => param.nvarchar(name, value === undefined ? null : value, length);

/** Checks the request can build (approved, application completed) and opens a new attempt. */
function startAttempt(buildRequestId, adminUserId, ctx) {
  return executeProcedureSingle('MobileCode_BuildRequest_Start_sp', [param.int('BuildRequestID', buildRequestId), param.int('AdminUserID', adminUserId)], ctx);
}

function createExpoBuild(attemptId, buildRequestId, profileName, ctx) {
  return executeProcedure(
    'MobileCode_ExpoBuild_Create_sp',
    [param.int('AttemptID', attemptId), param.int('BuildRequestID', buildRequestId), nv('ProfileName', profileName, 40)],
    ctx,
  );
}

/** Only the fields given are changed. */
function updateExpoBuild(attemptId, f, ctx) {
  const int = (name, v) => param.int(name, Number.isFinite(v) ? Math.round(v) : null);
  return executeProcedure(
    'MobileCode_ExpoBuild_Update_sp',
    [
      param.int('AttemptID', attemptId),
      nv('Status', f.status, 30),
      nv('EasBuildID', f.easBuildId, 100),
      nv('EasStatus', f.easStatus, 30),
      nv('Phase', f.phase == null ? null : String(f.phase).slice(0, 120), 120),
      int('QueuePosition', f.queuePosition),
      int('WaitSeconds', f.waitSeconds),
      param.bit('ClearQueue', f.clearQueue ? 1 : 0),
      nv('LogsURL', f.logsUrl, 2000),
      nv('ArtifactURL', f.artifactUrl, 2000),
      nv('LogTail', f.logTail == null ? null : String(f.logTail).slice(-4000), 4000),
      nv('ExpoProject', f.expoProject, 200),
      nv('ErrorMessage', f.errorMessage == null ? null : String(f.errorMessage).slice(0, 2000), 2000),
    ],
    ctx,
  );
}

/** A line in the build history (View Logs). level: INFO | SUCCESS | WARN | ERROR */
function addLog(attemptId, step, level, message, ctx) {
  return executeProcedure(
    'MobileCode_BuildRequest_Log_sp',
    [param.int('AttemptID', attemptId), nv('StepCode', step, 60), nv('LogLevel', level, 12), nv('Message', String(message).slice(0, 2000), 2000)],
    ctx,
  );
}

/** Closes the attempt and the request (Completed / Failed; a failed request can be built again). */
function finishAttempt(buildRequestId, attemptId, succeeded, errorMessage, ctx) {
  return executeProcedure(
    'MobileCode_BuildRequest_Finish_sp',
    [param.int('BuildRequestID', buildRequestId), param.int('AttemptID', attemptId), param.bit('Succeeded', succeeded ? 1 : 0), nv('ErrorMessage', errorMessage || null, 2000)],
    ctx,
  );
}

/** Expo builds of a request, newest first (access checked in SQL). */
async function listExpoBuilds(buildRequestId, user, ctx) {
  const { recordsets } = await executeProcedure(
    'MobileCode_ExpoBuild_List_sp',
    [param.int('BuildRequestID', buildRequestId), param.int('UserID', user.userId), nv('RoleName', user.role, 50)],
    ctx,
  );
  return recordsets[0] || [];
}

async function listActiveExpoBuilds(ctx) {
  const { recordsets } = await executeProcedure('MobileCode_ExpoBuild_ListActive_sp', [], ctx);
  return recordsets[0] || [];
}

module.exports = { startAttempt, createExpoBuild, updateExpoBuild, addLog, finishAttempt, listExpoBuilds, listActiveExpoBuilds };
