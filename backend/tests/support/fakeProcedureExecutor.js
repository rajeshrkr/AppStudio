'use strict';

/**
 * TEST / DEMO HARNESS ONLY - in-memory emulation of the MobileCode_ stored procedures.
 * Mirrors each procedure's parameters, result sets and THROW error numbers so that the
 * Express layer can be integration-tested without a SQL Server instance.
 * The real behaviour is defined by database/storedProcedures/*.sql; run the same test
 * suite with TEST_DB=real against SQL Server to verify the real procedures.
 */
const bcrypt = require('bcryptjs');
const { createGatewayRegistryHandlers } = require('./fakeGatewayRegistry');

function sqlError(number, message) {
  const err = new Error(message);
  err.name = 'RequestError';
  err.number = number;
  return err;
}

function createFakeProcedureExecutor({ seedUsers = true, seedDemoData = false } = {}) {
  const state = {
    users: [],
    projects: [],
    versions: [],
    versionScreens: [],
    screens: [],
    designVersions: [],
    audit: [],
    seq: { user: 0, project: 0, version: 0, screen: 0, designVersion: 0, audit: 0, rowVer: 0 },
  };
  const now = () => new Date();
  const nextRowVer = () => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64BE(BigInt(++state.seq.rowVer));
    return b;
  };
  const trim = (v) => (v == null ? v : String(v).trim());
  const blankToNull = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
  const STATUSES = ['Draft', 'Active', 'Inactive'];

  const liveProject = (id) => state.projects.find((p) => p.ProjectID === id && !p.IsDeleted);
  const projectSummary = (p) => ({
    ProjectID: p.ProjectID,
    ProjectName: p.ProjectName,
    Description: p.Description,
    CurrentVersion: p.CurrentVersion,
    Status: p.Status,
    CreatedBy: p.CreatedBy,
    CreatedDate: p.CreatedDate,
    UpdatedBy: p.UpdatedBy,
    LastUpdated: p.UpdatedDate || p.CreatedDate,
    RowVer: p.RowVer,
    AppDisplayName: p.AppDisplayName ?? null,
    ExpoSlug: p.ExpoSlug ?? null,
    AndroidPackage: p.AndroidPackage ?? null,
    ApiBaseUrlDev: p.ApiBaseUrlDev ?? null,
    ApiBaseUrlTest: p.ApiBaseUrlTest ?? null,
    ThemePrimaryColor: p.ThemePrimaryColor ?? null,
    ScreenCount: state.screens.filter((s) => s.ProjectID === p.ProjectID && !s.IsDeleted).length,
  });
  const screenRow = (s) => ({
    ScreenID: s.ScreenID,
    ProjectID: s.ProjectID,
    ProjectName: state.projects.find((p) => p.ProjectID === s.ProjectID).ProjectName,
    ScreenName: s.ScreenName,
    Description: s.Description,
    ScreenType: s.ScreenType,
    Status: s.Status,
    DesignJson: s.DesignJson,
    CreatedBy: s.CreatedBy,
    CreatedDate: s.CreatedDate,
    UpdatedBy: s.UpdatedBy,
    LastUpdated: s.UpdatedDate || s.CreatedDate,
    RowVer: s.RowVer,
  });
  const page = (rows, p) => {
    const pageNumber = !p.PageNumber || p.PageNumber < 1 ? 1 : p.PageNumber;
    let pageSize = !p.PageSize || p.PageSize < 1 ? 10 : p.PageSize;
    if (pageSize > 200) pageSize = 200;
    const total = rows.length;
    return rows.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map((r) => ({ ...r, TotalCount: total }));
  };
  const matches = (search, ...fields) => {
    const s = blankToNull(search);
    if (!s) return true;
    return fields.some((f) => f != null && String(f).toLowerCase().includes(s.toLowerCase()));
  };
  const audit = (p) => {
    state.audit.push({
      AuditID: ++state.seq.audit,
      CorrelationID: p.CorrelationID ?? null,
      UserName: p.UserName ?? null,
      ModuleName: p.ModuleName,
      ActionName: p.ActionName,
      EntityType: p.EntityType ?? null,
      EntityID: p.EntityID != null ? String(p.EntityID) : null,
      ProjectID: p.ProjectID ?? null,
      Outcome: ['Success', 'Failure', 'Denied'].includes(p.Outcome) ? p.Outcome : p.Outcome == null ? 'Success' : 'Failure',
      Details: p.Details ?? null,
      ClientIP: p.ClientIP ?? null,
      CreatedDate: now(),
    });
    return state.seq.audit;
  };
  const nextVersion = (current, bump) => {
    let [ma, mi, pa] = String(current)
      .split('.')
      .map((x) => Number.parseInt(x, 10) || 0);
    if (bump === 'Major') {
      ma += 1;
      mi = 0;
      pa = 0;
    } else if (bump === 'Minor') {
      mi += 1;
      pa = 0;
    } else {
      pa += 1;
    }
    return `${ma}.${mi}.${pa}`;
  };

  /** Mirrors MobileCode_ProjectVersion_Snapshotsp. */
  const snapshot = (pr, version) => {
    version.SettingsJson = JSON.stringify({
      projectName: pr.ProjectName,
      appDisplayName: pr.AppDisplayName ?? null,
      expoSlug: pr.ExpoSlug ?? null,
      androidPackage: pr.AndroidPackage ?? null,
      apiBaseUrlDev: pr.ApiBaseUrlDev ?? null,
      apiBaseUrlTest: pr.ApiBaseUrlTest ?? null,
      themePrimaryColor: pr.ThemePrimaryColor ?? null,
    });
    state.screens
      .filter((s) => s.ProjectID === pr.ProjectID && !s.IsDeleted)
      .forEach((s) =>
        state.versionScreens.push({
          ProjectVersionID: version.ProjectVersionID,
          ScreenID: s.ScreenID,
          ScreenName: s.ScreenName,
          ScreenStatus: s.Status,
          DesignVersionNo: s.CurrentDesignVersionNo ?? null,
        }),
      );
  };
  const versionRow = (v, pr) => {
    const rows = state.versionScreens.filter((x) => x.ProjectVersionID === v.ProjectVersionID);
    return {
      ...v,
      IsCurrent: v.VersionNumber === pr.CurrentVersion,
      HasSnapshot: Boolean(v.SettingsJson),
      SnapshotScreenCount: rows.length,
      SnapshotDesignCount: rows.filter((x) => x.DesignVersionNo != null).length,
    };
  };

  const procedures = {
    MobileCode_Health_Checksp: () => [[{ IsHealthy: true, DatabaseName: 'FakeDb', ServerTimeUtc: now() }]],

    MobileCode_AuditLog_Insertsp: (p) => {
      if (!p.ModuleName || !p.ActionName) throw sqlError(50400, 'Audit module and action are required.');
      return [[{ AuditID: audit(p) }]];
    },
    MobileCode_AuditLog_Listsp: (p) => {
      const rows = state.audit
        .filter(
          (a) =>
            (p.ProjectID == null || a.ProjectID === p.ProjectID) &&
            (p.ModuleName == null || a.ModuleName === p.ModuleName) &&
            (p.UserName == null || a.UserName === p.UserName) &&
            (p.FromDate == null || a.CreatedDate >= p.FromDate) &&
            (p.ToDate == null || a.CreatedDate < p.ToDate) &&
            (matches(p.Search, a.ActionName, a.EntityID, a.Details) || a.CorrelationID === blankToNull(p.Search)),
        )
        .sort((x, y) => y.CreatedDate - x.CreatedDate || y.AuditID - x.AuditID)
        .map((a) => ({ ...a, ProjectName: (state.projects.find((pr) => pr.ProjectID === a.ProjectID) || {}).ProjectName || null }));
      return [page(rows, { ...p, PageSize: p.PageSize || 25 })];
    },

    MobileCode_User_GetByUserNamesp: (p) => [state.users.filter((u) => u.UserName === p.UserName)],
    MobileCode_User_Createsp: (p) => {
      const userName = trim(p.UserName);
      if (!userName) throw sqlError(50400, 'User name is required.');
      if (state.users.some((u) => u.UserName === userName)) throw sqlError(50409, 'A user with this user name already exists.');
      const user = {
        UserID: ++state.seq.user,
        UserName: userName,
        DisplayName: p.DisplayName,
        PasswordHash: p.PasswordHash,
        RoleName: p.RoleName || 'Developer',
        IsActive: true,
        LastLoginDate: null,
      };
      state.users.push(user);
      audit({ ModuleName: 'Users', ActionName: 'Create', UserName: p.CreatedBy, EntityType: 'User', EntityID: userName });
      return [[{ UserID: user.UserID, UserName: user.UserName, DisplayName: user.DisplayName, RoleName: user.RoleName, IsActive: true }]];
    },
    MobileCode_User_UpdateLastLoginsp: (p) => {
      const u = state.users.find((x) => x.UserID === p.UserID);
      if (u) u.LastLoginDate = now();
      return [];
    },

    MobileCode_Project_Listsp: (p) => {
      const rows = state.projects
        .filter((x) => !x.IsDeleted)
        .map(projectSummary)
        .filter(
          (x) =>
            (blankToNull(p.Status) == null || x.Status === p.Status) &&
            (matches(p.Search, x.ProjectName, x.Description) || String(x.ProjectID) === blankToNull(p.Search)),
        )
        .sort((a, b) => a.ProjectID - b.ProjectID);
      return [page(rows, p)];
    },
    MobileCode_Project_GetByIdsp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      return [[projectSummary(pr)]];
    },
    MobileCode_Project_Createsp: (p) => {
      const name = trim(p.ProjectName);
      if (!name) throw sqlError(50400, 'Project name is required.');
      if (!STATUSES.includes(p.Status)) throw sqlError(50400, 'Status must be Draft, Active or Inactive.');
      if (state.projects.some((x) => !x.IsDeleted && x.ProjectName === name)) throw sqlError(50409, 'A project with this name already exists.');
      const pr = {
        ProjectID: ++state.seq.project,
        ProjectName: name,
        Description: blankToNull(p.Description),
        CurrentVersion: '0.1.0',
        Status: p.Status,
        IsDeleted: false,
        CreatedBy: p.UserName,
        CreatedDate: now(),
        UpdatedBy: null,
        UpdatedDate: null,
        RowVer: nextRowVer(),
      };
      state.projects.push(pr);
      const initial = {
        ProjectVersionID: ++state.seq.version,
        ProjectID: pr.ProjectID,
        VersionNumber: '0.1.0',
        ReleaseNotes: 'Initial version',
        CreatedBy: p.UserName,
        CreatedDate: now(),
        SettingsJson: null,
      };
      state.versions.push(initial);
      snapshot(pr, initial);
      audit({
        ...p,
        ModuleName: 'Projects',
        ActionName: 'Create',
        EntityType: 'Project',
        EntityID: pr.ProjectID,
        ProjectID: pr.ProjectID,
        Details: JSON.stringify({ projectName: name, status: p.Status }),
      });
      return [[projectSummary(pr)]];
    },
    MobileCode_Project_Updatesp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      const name = trim(p.ProjectName);
      if (!name) throw sqlError(50400, 'Project name is required.');
      if (!STATUSES.includes(p.Status)) throw sqlError(50400, 'Status must be Draft, Active or Inactive.');
      if (state.projects.some((x) => !x.IsDeleted && x.ProjectName === name && x.ProjectID !== pr.ProjectID))
        throw sqlError(50409, 'A project with this name already exists.');
      if (p.RowVer && !pr.RowVer.equals(p.RowVer)) throw sqlError(50409, 'This project was changed by another user. Reload it and try again.');
      Object.assign(pr, {
        ProjectName: name,
        Description: blankToNull(p.Description),
        Status: p.Status,
        UpdatedBy: p.UserName,
        UpdatedDate: now(),
        RowVer: nextRowVer(),
      });
      audit({
        ...p,
        ModuleName: 'Projects',
        ActionName: 'Update',
        EntityType: 'Project',
        EntityID: pr.ProjectID,
        ProjectID: pr.ProjectID,
        Details: JSON.stringify({ projectName: name, status: p.Status }),
      });
      return [[projectSummary(pr)]];
    },
    MobileCode_Project_Deletesp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      state.screens
        .filter((s) => s.ProjectID === pr.ProjectID && !s.IsDeleted)
        .forEach((s) => Object.assign(s, { IsDeleted: true, UpdatedBy: p.UserName, UpdatedDate: now() }));
      Object.assign(pr, { IsDeleted: true, UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      audit({ ...p, ModuleName: 'Projects', ActionName: 'Delete', EntityType: 'Project', EntityID: pr.ProjectID, ProjectID: pr.ProjectID });
      return [[{ ProjectID: pr.ProjectID, IsDeleted: true }]];
    },

    MobileCode_ProjectVersion_Listsp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      const rows = state.versions
        .filter((v) => v.ProjectID === pr.ProjectID)
        .sort((a, b) => b.CreatedDate - a.CreatedDate || b.ProjectVersionID - a.ProjectVersionID)
        .map((v) => {
          const { SettingsJson, ...row } = versionRow(v, pr);
          return row;
        });
      return [rows];
    },
    MobileCode_ProjectVersion_Createsp: (p) => {
      if (!['Major', 'Minor', 'Patch'].includes(p.BumpType)) throw sqlError(50400, 'Version type must be Major, Minor or Patch.');
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      const from = pr.CurrentVersion;
      const to = nextVersion(from, p.BumpType);
      const v = {
        ProjectVersionID: ++state.seq.version,
        ProjectID: pr.ProjectID,
        VersionNumber: to,
        ReleaseNotes: blankToNull(p.ReleaseNotes),
        CreatedBy: p.UserName,
        CreatedDate: now(),
      };
      state.versions.push(v);
      Object.assign(pr, { CurrentVersion: to, UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      snapshot(pr, v);
      audit({
        ...p,
        ModuleName: 'Versions',
        ActionName: 'Create',
        EntityType: 'ProjectVersion',
        EntityID: to,
        ProjectID: pr.ProjectID,
        Details: JSON.stringify({ fromVersion: from, toVersion: to, bumpType: p.BumpType }),
      });
      const { SettingsJson, ...row } = versionRow(v, pr);
      return [[row]];
    },
    MobileCode_ProjectVersion_GetSnapshotsp: (p) => {
      const pr = liveProject(p.ProjectID);
      const v = pr && state.versions.find((x) => x.ProjectVersionID === p.ProjectVersionID && x.ProjectID === pr.ProjectID);
      if (!v) throw sqlError(50404, 'Project version not found.');
      const screens = state.versionScreens
        .filter((x) => x.ProjectVersionID === v.ProjectVersionID)
        .sort((a, b) => a.ScreenID - b.ScreenID)
        .map(({ ScreenID, ScreenName, ScreenStatus, DesignVersionNo }) => ({ ScreenID, ScreenName, ScreenStatus, DesignVersionNo }));
      return [
        [
          {
            ProjectVersionID: v.ProjectVersionID,
            VersionNumber: v.VersionNumber,
            SettingsJson: v.SettingsJson,
            CreatedBy: v.CreatedBy,
            CreatedDate: v.CreatedDate,
          },
        ],
        screens,
      ];
    },

    MobileCode_Screen_Listsp: (p) => {
      if (p.ProjectID != null && !liveProject(p.ProjectID)) throw sqlError(50404, 'Project not found.');
      const rows = state.screens
        .filter((s) => !s.IsDeleted && liveProject(s.ProjectID))
        .filter(
          (s) =>
            (p.ProjectID == null || s.ProjectID === p.ProjectID) &&
            (blankToNull(p.Status) == null || s.Status === p.Status) &&
            (matches(p.Search, s.ScreenName, s.Description) || String(s.ScreenID) === blankToNull(p.Search)),
        )
        .sort((a, b) => a.ProjectID - b.ProjectID || a.ScreenID - b.ScreenID)
        .map((s) => {
          const r = screenRow(s);
          delete r.DesignJson;
          return r;
        });
      return [page(rows, p)];
    },
    MobileCode_Screen_GetByIdsp: (p) => {
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted && liveProject(x.ProjectID));
      if (!s) throw sqlError(50404, 'Screen not found.');
      return [[screenRow(s)]];
    },
    MobileCode_Screen_Createsp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      const name = trim(p.ScreenName);
      if (!name) throw sqlError(50400, 'Screen name is required.');
      if (p.ScreenType !== 'Screen') throw sqlError(50400, 'Screen type is not supported.');
      if (!STATUSES.includes(p.Status)) throw sqlError(50400, 'Status must be Draft, Active or Inactive.');
      if (state.screens.some((s) => !s.IsDeleted && s.ProjectID === pr.ProjectID && s.ScreenName === name))
        throw sqlError(50409, 'A screen with this name already exists in the project.');
      const s = {
        ScreenID: ++state.seq.screen,
        ProjectID: pr.ProjectID,
        ScreenName: name,
        Description: blankToNull(p.Description),
        ScreenType: p.ScreenType,
        Status: p.Status,
        DesignJson: null,
        IsDeleted: false,
        CreatedBy: p.UserName,
        CreatedDate: now(),
        UpdatedBy: null,
        UpdatedDate: null,
        RowVer: nextRowVer(),
      };
      state.screens.push(s);
      Object.assign(pr, { UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      audit({
        ...p,
        ModuleName: 'Screens',
        ActionName: 'Create',
        EntityType: 'Screen',
        EntityID: s.ScreenID,
        ProjectID: pr.ProjectID,
        Details: JSON.stringify({ screenName: name, screenType: p.ScreenType, status: p.Status }),
      });
      return [[screenRow(s)]];
    },
    MobileCode_Screen_Updatesp: (p) => {
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted && liveProject(x.ProjectID));
      if (!s) throw sqlError(50404, 'Screen not found.');
      const name = trim(p.ScreenName);
      if (!name) throw sqlError(50400, 'Screen name is required.');
      if (p.ScreenType !== 'Screen') throw sqlError(50400, 'Screen type is not supported.');
      if (!STATUSES.includes(p.Status)) throw sqlError(50400, 'Status must be Draft, Active or Inactive.');
      if (state.screens.some((x) => !x.IsDeleted && x.ProjectID === s.ProjectID && x.ScreenName === name && x.ScreenID !== s.ScreenID))
        throw sqlError(50409, 'A screen with this name already exists in the project.');
      if (p.RowVer && !s.RowVer.equals(p.RowVer)) throw sqlError(50409, 'This screen was changed by another user. Reload it and try again.');
      Object.assign(s, {
        ScreenName: name,
        Description: blankToNull(p.Description),
        ScreenType: p.ScreenType,
        Status: p.Status,
        UpdatedBy: p.UserName,
        UpdatedDate: now(),
        RowVer: nextRowVer(),
      });
      Object.assign(liveProject(s.ProjectID), { UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      audit({
        ...p,
        ModuleName: 'Screens',
        ActionName: 'Update',
        EntityType: 'Screen',
        EntityID: s.ScreenID,
        ProjectID: s.ProjectID,
        Details: JSON.stringify({ screenName: name, screenType: p.ScreenType, status: p.Status }),
      });
      return [[screenRow(s)]];
    },
    MobileCode_Screen_Deletesp: (p) => {
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted);
      if (!s) throw sqlError(50404, 'Screen not found.');
      Object.assign(s, { IsDeleted: true, UpdatedBy: p.UserName, UpdatedDate: now() });
      const pr = state.projects.find((x) => x.ProjectID === s.ProjectID);
      Object.assign(pr, { UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      audit({ ...p, ModuleName: 'Screens', ActionName: 'Delete', EntityType: 'Screen', EntityID: s.ScreenID, ProjectID: s.ProjectID });
      return [[{ ScreenID: s.ScreenID, ProjectID: s.ProjectID, IsDeleted: true }]];
    },

    MobileCode_ScreenDesign_GetCurrentsp: (p) => {
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted && liveProject(x.ProjectID));
      if (!s) throw sqlError(50404, 'Screen not found.');
      const v = state.designVersions.find((x) => x.ScreenID === s.ScreenID && x.VersionNo === s.CurrentDesignVersionNo);
      return [
        [
          {
            ScreenID: s.ScreenID,
            ProjectID: s.ProjectID,
            ProjectName: liveProject(s.ProjectID).ProjectName,
            ScreenName: s.ScreenName,
            DesignJson: s.DesignJson,
            CurrentDesignVersionNo: s.CurrentDesignVersionNo ?? null,
            DesignSavedBy: v ? v.CreatedBy : null,
            DesignSavedDate: v ? v.CreatedDate : null,
          },
        ],
      ];
    },
    MobileCode_ScreenDesign_Savesp: (p) => {
      let parsed = null;
      try {
        parsed = JSON.parse(p.DesignJson);
      } catch {
        parsed = null;
      }
      if (!parsed || typeof parsed !== 'object') throw sqlError(50400, 'Design must be a valid JSON document.');
      if (!blankToNull(p.SchemaVersion)) throw sqlError(50400, 'Schema version is required.');
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted && liveProject(x.ProjectID));
      if (!s) throw sqlError(50404, 'Screen not found.');
      const currentNo = s.CurrentDesignVersionNo ?? 0;
      if (p.ExpectedVersionNo != null && p.ExpectedVersionNo !== currentNo)
        throw sqlError(50409, 'This design was saved by another user. Reload it and try again.');
      const v = {
        ScreenDesignVersionID: ++state.seq.designVersion,
        ScreenID: s.ScreenID,
        VersionNo: currentNo + 1,
        SchemaVersion: p.SchemaVersion,
        DesignJson: p.DesignJson,
        Comment: blankToNull(p.Comment),
        CreatedBy: p.UserName,
        CreatedDate: now(),
      };
      state.designVersions.push(v);
      Object.assign(s, { DesignJson: p.DesignJson, CurrentDesignVersionNo: v.VersionNo, UpdatedBy: p.UserName, UpdatedDate: now(), RowVer: nextRowVer() });
      Object.assign(liveProject(s.ProjectID), { UpdatedBy: p.UserName, UpdatedDate: now() });
      audit({
        ...p,
        ModuleName: 'Designs',
        ActionName: 'Save',
        EntityType: 'Screen',
        EntityID: s.ScreenID,
        ProjectID: s.ProjectID,
        Details: JSON.stringify({ versionNo: v.VersionNo, schemaVersion: p.SchemaVersion, length: p.DesignJson.length }),
      });
      const { DesignJson, ...rest } = v;
      return [[{ ...rest, IsCurrent: true }]];
    },
    MobileCode_ScreenDesignVersion_Listsp: (p) => {
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted);
      if (!s) throw sqlError(50404, 'Screen not found.');
      return [
        state.designVersions
          .filter((v) => v.ScreenID === s.ScreenID)
          .sort((a, b) => b.VersionNo - a.VersionNo)
          .map(({ DesignJson, ...v }) => ({ ...v, DesignLength: DesignJson.length, IsCurrent: v.VersionNo === s.CurrentDesignVersionNo })),
      ];
    },
    MobileCode_ScreenDesignVersion_GetByNumbersp: (p) => {
      const s = state.screens.find((x) => x.ScreenID === p.ScreenID && !x.IsDeleted);
      const v = s && state.designVersions.find((x) => x.ScreenID === s.ScreenID && x.VersionNo === p.VersionNo);
      if (!v) throw sqlError(50404, 'Design version not found.');
      return [[{ ...v, IsCurrent: v.VersionNo === s.CurrentDesignVersionNo }]];
    },
    MobileCode_ProjectSetting_Updatesp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      Object.assign(pr, {
        AppDisplayName: blankToNull(p.AppDisplayName),
        ExpoSlug: blankToNull(p.ExpoSlug),
        AndroidPackage: blankToNull(p.AndroidPackage),
        ApiBaseUrlDev: blankToNull(p.ApiBaseUrlDev),
        ApiBaseUrlTest: blankToNull(p.ApiBaseUrlTest),
        ThemePrimaryColor: blankToNull(p.ThemePrimaryColor),
        UpdatedBy: p.UserName,
        UpdatedDate: now(),
        RowVer: nextRowVer(),
      });
      audit({ ...p, ModuleName: 'Settings', ActionName: 'Update', EntityType: 'Project', EntityID: pr.ProjectID, ProjectID: pr.ProjectID });
      return [[projectSummary(pr)]];
    },
    MobileCode_Project_GetExportDatasp: (p) => {
      const pr = liveProject(p.ProjectID);
      if (!pr) throw sqlError(50404, 'Project not found.');
      if (p.ProjectVersionID != null) {
        const v = state.versions.find((x) => x.ProjectVersionID === p.ProjectVersionID && x.ProjectID === pr.ProjectID);
        if (!v) throw sqlError(50404, 'Project version not found.');
        const rows = state.versionScreens
          .filter((x) => x.ProjectVersionID === v.ProjectVersionID)
          .sort((a, b) => a.ScreenID - b.ScreenID)
          .map((x) => {
            const dv = state.designVersions.find((d) => d.ScreenID === x.ScreenID && d.VersionNo === x.DesignVersionNo);
            return {
              ScreenID: x.ScreenID,
              ScreenName: x.ScreenName,
              Status: x.ScreenStatus,
              DesignJson: dv ? dv.DesignJson : null,
              CurrentDesignVersionNo: x.DesignVersionNo,
            };
          });
        return [[{ ...projectSummary(pr), CurrentVersion: v.VersionNumber, SettingsJson: v.SettingsJson, ProjectVersionID: v.ProjectVersionID }], rows];
      }
      const screens = state.screens
        .filter((s) => s.ProjectID === pr.ProjectID && !s.IsDeleted)
        .sort((a, b) => a.ScreenID - b.ScreenID)
        .map((s) => ({
          ScreenID: s.ScreenID,
          ScreenName: s.ScreenName,
          Status: s.Status,
          DesignJson: s.DesignJson,
          CurrentDesignVersionNo: s.CurrentDesignVersionNo ?? null,
        }));
      return [[{ ...projectSummary(pr), SettingsJson: null, ProjectVersionID: null }], screens];
    },

    MobileCode_Dashboard_GetSummarysp: () => {
      const live = state.projects.filter((x) => !x.IsDeleted).map(projectSummary);
      const counts = {
        ProjectCount: live.length,
        ActiveProjectCount: live.filter((x) => x.Status === 'Active').length,
        ScreenCount: state.screens.filter((s) => !s.IsDeleted && liveProject(s.ProjectID)).length,
        DataSourceCount: (state.operations || []).filter((o) => !o.IsDeleted).length,
      };
      const recent = [...live]
        .sort((a, b) => b.LastUpdated - a.LastUpdated || b.ProjectID - a.ProjectID)
        .slice(0, 5)
        .map(({ ProjectID, ProjectName, CurrentVersion, Status, LastUpdated, ScreenCount }) => ({
          ProjectID,
          ProjectName,
          CurrentVersion,
          Status,
          LastUpdated,
          ScreenCount,
        }));
      return [[counts], recent];
    },
  };

  Object.assign(procedures, createGatewayRegistryHandlers({ state, audit, sqlError, now, nextRowVer }));

  // Code changes of a project (features/codeChanges): none unless a test adds them to state.codeChangeSets.
  state.codeChangeSets = state.codeChangeSets || [];
  procedures.MobileCode_CodeChange_Get_sp = (p) => {
    const set = state.codeChangeSets.find((x) => x.ProjectID === p.ProjectID && (p.CodeChangeSetID ? x.CodeChangeSetID === p.CodeChangeSetID : x.IsCurrent));
    return set ? [[set], set.files || []] : [[], []];
  };

  async function executor(procedureName, params) {
    const handler = procedures[procedureName];
    if (!handler) throw sqlError(2812, `Could not find stored procedure '${procedureName}'.`);
    const p = Object.fromEntries(params.map((x) => [x.name, x.value === undefined ? null : x.value]));
    return { recordsets: handler(p) };
  }

  executor.state = state;
  executor.call = (name, params) =>
    executor(
      name,
      Object.entries(params).map(([k, v]) => ({ name: k, value: v })),
    );

  if (seedUsers) {
    state.users.push(
      {
        UserID: ++state.seq.user,
        UserName: 'developer',
        DisplayName: 'Developer',
        PasswordHash: bcrypt.hashSync('Developer@123', 10),
        RoleName: 'Developer',
        IsActive: true,
      },
      {
        UserID: ++state.seq.user,
        UserName: 'admin',
        DisplayName: 'Administrator',
        PasswordHash: bcrypt.hashSync('Admin@123', 10),
        RoleName: 'Administrator',
        IsActive: true,
      },
      {
        UserID: ++state.seq.user,
        UserName: 'disabled',
        DisplayName: 'Disabled User',
        PasswordHash: bcrypt.hashSync('Disabled@123', 10),
        RoleName: 'Developer',
        IsActive: false,
      },
    );
  }
  if (seedDemoData) seedDemo(executor);
  return executor;
}

/** Demo data matching the approved UI mockups. */
function seedDemo(executor) {
  const u = { UserName: 'developer', CorrelationID: 'seed-demo-data', ClientIP: '127.0.0.1' };
  const projects = [
    ['Field Service App', 'Field service management application', 'Active'],
    ['Inventory Mobile', 'Inventory and stock management', 'Active'],
    ['Customer Portal', 'Customer self service portal', 'Active'],
    ['Sales Tracker', 'Sales tracking app', 'Draft'],
    ['Asset Management', 'Asset tracking and maintenance', 'Active'],
  ];
  projects.forEach(([ProjectName, Description, Status]) => executor.call('MobileCode_Project_Createsp', { ProjectName, Description, Status, ...u }));
  const bumps = { 1: ['Minor', 'Minor', 'Major'], 2: ['Minor', 'Minor'], 3: ['Major', 'Minor', 'Minor'], 5: ['Minor', 'Minor', 'Minor', 'Minor'] };
  Object.entries(bumps).forEach(([id, list]) =>
    list.forEach((BumpType) =>
      executor.call('MobileCode_ProjectVersion_Createsp', { ProjectID: Number(id), BumpType, ReleaseNotes: `${BumpType} release`, ...u }),
    ),
  );
  [
    ['Home', 'Main dashboard', 'Active'],
    ['Work Orders', 'Work order list', 'Active'],
    ['Order Details', 'Order details view', 'Active'],
    ['Settings', 'Application settings', 'Draft'],
  ].forEach(([ScreenName, Description, Status]) =>
    executor.call('MobileCode_Screen_Createsp', { ProjectID: 1, ScreenName, Description, ScreenType: 'Screen', Status, ...u }),
  );
  [
    [2, 'Stock List'],
    [2, 'Stock Adjustment'],
    [3, 'Login'],
    [3, 'My Tickets'],
    [5, 'Asset Register'],
    [5, 'Maintenance Log'],
    [4, 'Leads'],
    [4, 'Opportunities'],
  ].forEach(([ProjectID, ScreenName]) =>
    executor.call('MobileCode_Screen_Createsp', { ProjectID, ScreenName, Description: `${ScreenName} screen`, ScreenType: 'Screen', Status: 'Active', ...u }),
  );
  // Phase 2A walking-skeleton designs on "Work Orders" (screen 2) and "Order Details" (screen 3).
  try {
    const path = require('path');
    const fs = require('fs');
    const dir = path.resolve(__dirname, '../../../samples/designs');
    [
      [2, 'work-orders.design.json'],
      [3, 'order-details.design.json'],
    ].forEach(([ScreenID, file]) => {
      const design = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      design.screen.screenId = ScreenID;
      executor.call('MobileCode_ScreenDesign_Savesp', {
        ScreenID,
        DesignJson: JSON.stringify(design),
        SchemaVersion: design.schemaVersion,
        Comment: 'Walking skeleton sample',
        ...u,
      });
    });
    // Phase 3 J2 sample: the same journey bound to registered gateway operations (screens 13 and 14).
    [
      ['Work Orders (SQL)', 'work-orders-db.design.json', 'Gateway sample (J2)'],
      ['Order Details (SQL)', 'order-details-db.design.json', 'Gateway sample (J2)'],
      ['Field Dashboard', 'components-showcase.design.json', 'CR-002 components'], // screen 15
      ['New Work Order', 'new-work-order.design.json', 'Actions, Date Picker, File Upload (J3)'], // screen 16
      ['Parts and Crew', 'parts-and-crew.design.json', 'Editable grids (J4)'], // screen 17
    ].forEach(([ScreenName, file, note]) => {
      executor.call('MobileCode_Screen_Createsp', {
        ProjectID: 1,
        ScreenName,
        Description: note,
        ScreenType: 'Screen',
        Status: 'Active',
        ...u,
      });
      const ScreenID = executor.state.screens.at(-1).ScreenID;
      const design = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      design.screen.screenId = ScreenID;
      executor.call('MobileCode_ScreenDesign_Savesp', {
        ScreenID,
        DesignJson: JSON.stringify(design),
        SchemaVersion: design.schemaVersion,
        Comment: note,
        ...u,
      });
    });
    executor.call('MobileCode_ProjectSetting_Updatesp', {
      ProjectID: 1,
      AppDisplayName: 'Field Service',
      ExpoSlug: 'field-service-app',
      AndroidPackage: 'com.mobilecode.fieldservice',
      ApiBaseUrlDev: 'http://localhost:4100',
      ApiBaseUrlTest: null,
      ThemePrimaryColor: '#1a5fd0',
      ...u,
    });
  } catch {
    // samples folder not present - demo continues without designs
  }
  // Stagger "last updated" so the dashboard ordering matches the mockup.
  const base = new Date('2026-10-22T09:30:00Z').getTime();
  executor.state.projects.forEach((p, i) => {
    p.UpdatedDate = new Date(base - i * 86400000);
  });
}

module.exports = { createFakeProcedureExecutor, sqlError };
