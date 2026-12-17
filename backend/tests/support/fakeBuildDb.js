'use strict';

/**
 * In-memory stand-in for the build procedures (same rules as sql/02 for what the Expo build flow uses).
 * Install with setProcedureExecutor(db.execute).
 */
function createFakeBuildDb({ settingsCipher = null, accountName = 'acme-mobile' } = {}) {
  const requests = new Map([[1, { BuildRequestID: 1, ProjectID: 6, ApprovalStatus: 'Approved', BuildStatus: 'NotStarted' }]]);
  // External app versions (Increment 95): addExternalRequest() adds a version and an approved request for it.
  const versions = new Map();
  // Build variables (Increment 98): { project: { [id]: [{ VarName, ValueEncrypted }] }, external: { [id]: [...] } }
  const variables = { project: {}, external: {} };
  const attempts = new Map();
  const expo = new Map();
  const logs = [];
  let settings = settingsCipher ? { AccountName: accountName, TokenCipher: settingsCipher } : null;
  let nextAttempt = 1;
  const v = (params) => Object.fromEntries(params.map((p) => [p.name, p.value]));
  const fail = (number, message) => Object.assign(new Error(message), { number });

  const procedures = {
    MobileCode_ExpoSettings_Get_sp: () => [settings ? [settings] : []],
    MobileCode_ExpoSettings_Save_sp: (p) => {
      settings = { AccountName: p.AccountName, TokenCipher: p.TokenCipher };
      return [[{ AccountName: p.AccountName, Configured: true }]];
    },
    MobileCode_BuildRequest_Start_sp: (p) => {
      const r = requests.get(p.BuildRequestID);
      if (!r || r.ApprovalStatus !== 'Approved' || !['NotStarted', 'Failed'].includes(r.BuildStatus)) throw fail(50409, 'Approved request with no active or completed build required.');
      r.BuildStatus = 'Building';
      const AttemptNumber = [...attempts.values()].filter((a) => a.BuildRequestID === r.BuildRequestID).length + 1;
      const a = { AttemptID: nextAttempt++, BuildRequestID: r.BuildRequestID, AttemptNumber, Status: 'Building', StartedDate: new Date().toISOString(), FinishedDate: null };
      attempts.set(a.AttemptID, a);
      return [[{ ProjectID: r.ProjectID || null, ExternalAppVersionID: r.ExternalAppVersionID || null, EasProfile: r.EasProfile || null, AttemptID: a.AttemptID, AttemptNumber }]];
    },
    MobileCode_BuildVariable_GetForBuild_sp: (p) => [(p.ProjectID ? variables.project[p.ProjectID] : variables.external[p.ExternalAppID]) || []],
    MobileCode_ExternalAppVersion_Get_sp: (p) => {
      const ver = versions.get(p.ExternalAppVersionID);
      if (!ver) throw fail(50404, 'App version not found.');
      return [[ver]];
    },
    MobileCode_ExpoBuild_Create_sp: (p) => {
      const a = attempts.get(p.AttemptID);
      if (!a || a.Status !== 'Building') throw fail(50409, 'Build attempt is not active.');
      expo.set(p.AttemptID, { AttemptID: p.AttemptID, BuildRequestID: p.BuildRequestID, Status: 'Preparing', ProfileName: p.ProfileName, Phase: 'Preparing the app source', UpdatedAt: new Date().toISOString() });
      return [];
    },
    MobileCode_ExpoBuild_Update_sp: (p) => {
      const e = expo.get(p.AttemptID);
      if (!e) throw fail(50404, 'Expo build not found.');
      if (p.Status && !['Preparing', 'Queued', 'Building', 'Completed', 'Failed', 'Cancelled'].includes(p.Status)) throw fail(50400, 'Invalid Expo build status.');
      const map = { Status: 'Status', EasBuildID: 'EasBuildID', EasStatus: 'EasStatus', Phase: 'Phase', QueuePosition: 'QueuePosition', WaitSeconds: 'WaitSeconds', LogsURL: 'LogsURL', ArtifactURL: 'ArtifactURL', LogTail: 'LogTail', ExpoProject: 'ExpoProject', ErrorMessage: 'ErrorMessage' };
      Object.entries(map).forEach(([param, col]) => {
        if (p[param] !== null && p[param] !== undefined) e[col] = p[param];
      });
      if (p.ClearQueue) {
        e.QueuePosition = null;
        e.WaitSeconds = null;
      }
      e.UpdatedAt = new Date().toISOString();
      return [];
    },
    MobileCode_ExpoBuild_List_sp: (p) => [[...expo.values()].filter((e) => e.BuildRequestID === p.BuildRequestID).map((e) => ({ ...attempts.get(e.AttemptID), ...e })).reverse()],
    MobileCode_ExpoBuild_ListActive_sp: () => [
      [...expo.values()].filter((e) => ['Preparing', 'Queued', 'Building'].includes(e.Status) && attempts.get(e.AttemptID).Status === 'Building').map((e) => ({ ...e, StartedDate: attempts.get(e.AttemptID).StartedDate })),
    ],
    MobileCode_BuildRequest_Log_sp: (p) => {
      logs.push({ AttemptID: p.AttemptID, StepCode: p.StepCode, LogLevel: p.LogLevel, Message: p.Message });
      return [];
    },
    MobileCode_BuildRequest_Finish_sp: (p) => {
      const a = attempts.get(p.AttemptID);
      if (!a || a.Status !== 'Building') throw fail(50409, 'Build attempt is not active.');
      a.Status = p.Succeeded ? 'Completed' : 'Failed';
      a.FinishedDate = new Date().toISOString();
      a.ErrorMessage = p.ErrorMessage;
      requests.get(p.BuildRequestID).BuildStatus = a.Status;
      return [];
    },
  };

  async function execute(name, params) {
    const fn = procedures[name];
    if (!fn) throw new Error(`fakeBuildDb: ${name} is not implemented`);
    return { recordsets: fn(v(params)) };
  }
  /** version: { FileName, Checksum, AndroidPackage, ... }; returns the new build request id. */
  function addExternalRequest(version, easProfile) {
    const id = requests.size + 1;
    const versionId = 100 + id;
    versions.set(versionId, { ExternalAppVersionID: versionId, ExternalAppID: 1, AppName: 'Field Sales', VersionLabel: '1.4.0', Status: 'Ready', TestedLocally: true, ...version });
    requests.set(id, { BuildRequestID: id, ProjectID: null, ExternalAppVersionID: versionId, EasProfile: easProfile, ApprovalStatus: 'Approved', BuildStatus: 'NotStarted' });
    return id;
  }
  return { execute, requests, attempts, expo, logs, versions, variables, addExternalRequest, getSettings: () => settings };
}

module.exports = { createFakeBuildDb };
